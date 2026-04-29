/**
 * Stock Records Routes (Daily Entries)
 * GET  /api/records          - List records (with filters)
 * POST /api/records          - Create daily record
 * PUT  /api/records/:id      - Update record
 * GET  /api/records/dashboard - Today's summary
 * GET  /api/records/trends   - Chart data
 */

const express = require('express');
const { body, query, validationResult } = require('express-validator');
const { StockItem, StockRecord } = require('../models/Stock');
const { protect, authorize } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

router.use(protect);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const toDateString = (date) => new Date(date).toISOString().split('T')[0];

const todayString = () => toDateString(new Date());

/**
 * Get the opening stock for an item on a given date.
 * Opening stock = previous day's end-of-day stock.
 * If no previous record exists, returns 0.
 */
const getOpeningStock = async (itemId, dateString) => {
  const prevRecord = await StockRecord.findOne({
    item: itemId,
    dateString: { $lt: dateString },
    isDeleted: false,
  }).sort({ dateString: -1 });

  return prevRecord ? prevRecord.endOfDayStock : 0;
};

// ─── GET /api/records/dashboard ──────────────────────────────────────────────

router.get(
  '/dashboard',
  asyncHandler(async (req, res) => {
    const date = req.query.date || todayString();

    // Get all active items
    const items = await StockItem.find({ isDeleted: false }).lean();

    // Get today's records
    const todayRecords = await StockRecord.find({
      dateString: date,
      isDeleted: false,
    }).lean();

    const recordMap = {};
    todayRecords.forEach((r) => {
      recordMap[r.item.toString()] = r;
    });

    // Build dashboard summary for each item
    const summary = await Promise.all(
      items.map(async (item) => {
        const record = recordMap[item._id.toString()];
        const openingStock = record
          ? record.openingStock
          : await getOpeningStock(item._id, date);

        return {
          itemId: item._id,
          itemName: item.itemName,
          category: item.category,
          unit: item.unit,
          minimumStock: item.minimumStock,
          openingStock,
          soldToday: record?.soldToday || 0,
          stockAdded: record?.stockAdded || 0,
          endOfDayStock: record?.endOfDayStock ?? openingStock,
          hasRecord: !!record,
          recordId: record?._id,
          isLowStock: (record?.endOfDayStock ?? openingStock) <= item.minimumStock,
          notes: record?.notes,
        };
      })
    );

    // Aggregate stats
    const stats = {
      totalItems: items.length,
      totalSoldToday: summary.reduce((s, i) => s + i.soldToday, 0),
      totalStockValue: summary.reduce((s, i) => s + i.endOfDayStock, 0),
      lowStockItems: summary.filter((i) => i.isLowStock).length,
      itemsWithActivity: summary.filter((i) => i.hasRecord).length,
    };

    res.json({ success: true, date, stats, data: summary });
  })
);

// ─── GET /api/records/trends ─────────────────────────────────────────────────

router.get(
  '/trends',
  asyncHandler(async (req, res) => {
    const { itemId, days = 30 } = req.query;

    const endDate = todayString();
    const startDate = toDateString(
      new Date(Date.now() - parseInt(days) * 24 * 60 * 60 * 1000)
    );

    const filter = {
      dateString: { $gte: startDate, $lte: endDate },
      isDeleted: false,
    };

    if (itemId) filter.item = itemId;

    const records = await StockRecord.find(filter)
      .populate('item', 'itemName category')
      .sort({ dateString: 1 })
      .lean();

    res.json({ success: true, data: records });
  })
);

// ─── GET /api/records ────────────────────────────────────────────────────────

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      itemId,
      startDate,
      endDate,
      month,  // YYYY-MM
      year,   // YYYY
      page = 1,
      limit = 50,
    } = req.query;

    const filter = { isDeleted: false };

    if (itemId) filter.item = itemId;

    // Date range filtering
    if (startDate && endDate) {
      filter.dateString = { $gte: startDate, $lte: endDate };
    } else if (month) {
      // Month filter: YYYY-MM
      filter.dateString = { $gte: `${month}-01`, $lte: `${month}-31` };
    } else if (year) {
      filter.dateString = { $gte: `${year}-01-01`, $lte: `${year}-12-31` };
    } else if (startDate) {
      filter.dateString = { $gte: startDate };
    } else if (endDate) {
      filter.dateString = { $lte: endDate };
    }

    const pageNum = Math.max(1, parseInt(page));
    const limitNum = Math.min(200, Math.max(1, parseInt(limit)));
    const skip = (pageNum - 1) * limitNum;

    const [records, total] = await Promise.all([
      StockRecord.find(filter)
        .populate('item', 'itemName category unit')
        .populate('createdBy', 'username')
        .sort({ dateString: -1, itemName: 1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      StockRecord.countDocuments(filter),
    ]);

    res.json({
      success: true,
      total,
      page: pageNum,
      pages: Math.ceil(total / limitNum),
      limit: limitNum,
      data: records,
    });
  })
);

// ─── POST /api/records ───────────────────────────────────────────────────────

router.post(
  '/',
  authorize('admin', 'manager'),
  [
    body('itemId').notEmpty().withMessage('Item ID is required'),
    body('date').notEmpty().withMessage('Date is required'),
    body('soldToday')
      .isInt({ min: 0 })
      .withMessage('Sold quantity must be a non-negative integer'),
    body('stockAdded')
      .optional()
      .isInt({ min: 0 })
      .withMessage('Added stock must be a non-negative integer'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const { itemId, date, soldToday, stockAdded = 0, notes, openingStockOverride } = req.body;
    const dateString = toDateString(date);

    // Verify item exists
    const item = await StockItem.findById(itemId);
    if (!item || item.isDeleted) {
      return res.status(404).json({ success: false, message: 'Stock item not found' });
    }

    // Check for duplicate record
    const existing = await StockRecord.findOne({ item: itemId, dateString });
    if (existing && !existing.isDeleted) {
      return res.status(409).json({
        success: false,
        message: `A record for "${item.itemName}" on ${dateString} already exists. Use PUT to update it.`,
        existingRecordId: existing._id,
      });
    }

    // Auto-calculate opening stock from previous day
    let openingStock;
    if (openingStockOverride !== undefined && req.user.role === 'admin') {
      openingStock = parseInt(openingStockOverride);
    } else {
      openingStock = await getOpeningStock(itemId, dateString);
    }

    const endOfDayStock = openingStock + parseInt(stockAdded) - parseInt(soldToday);

    if (endOfDayStock < 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot sell ${soldToday} units. Only ${openingStock + parseInt(stockAdded)} units available.`,
      });
    }

    const record = await StockRecord.create({
      item: itemId,
      itemName: item.itemName,
      date: new Date(date),
      dateString,
      openingStock,
      soldToday: parseInt(soldToday),
      stockAdded: parseInt(stockAdded),
      endOfDayStock,
      notes,
      createdBy: req.user._id,
    });

    // Update item's currentStock
    await StockItem.findByIdAndUpdate(itemId, {
      currentStock: endOfDayStock,
      lastUpdated: new Date(),
    });

    res.status(201).json({
      success: true,
      message: 'Stock record created successfully',
      data: record,
    });
  })
);

// ─── PUT /api/records/:id ────────────────────────────────────────────────────

router.put(
  '/:id',
  authorize('admin', 'manager'),
  [
    body('soldToday').optional().isInt({ min: 0 }).withMessage('Sold quantity must be non-negative'),
    body('stockAdded').optional().isInt({ min: 0 }).withMessage('Added stock must be non-negative'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const record = await StockRecord.findById(req.params.id);
    if (!record || record.isDeleted) {
      return res.status(404).json({ success: false, message: 'Record not found' });
    }

    const { soldToday, stockAdded, notes } = req.body;

    if (soldToday !== undefined) record.soldToday = parseInt(soldToday);
    if (stockAdded !== undefined) record.stockAdded = parseInt(stockAdded);
    if (notes !== undefined) record.notes = notes;

    // Recalculate end of day stock
    const newEndOfDay = record.openingStock + record.stockAdded - record.soldToday;
    if (newEndOfDay < 0) {
      return res.status(400).json({
        success: false,
        message: `Cannot sell ${record.soldToday} units. Only ${record.openingStock + record.stockAdded} available.`,
      });
    }

    record.endOfDayStock = newEndOfDay;
    record.updatedBy = req.user._id;
    await record.save();

    // Update item currentStock if this is the latest record
    const latestRecord = await StockRecord.findOne({ item: record.item, isDeleted: false }).sort({ dateString: -1 });
    if (latestRecord?._id.equals(record._id)) {
      await StockItem.findByIdAndUpdate(record.item, {
        currentStock: record.endOfDayStock,
        lastUpdated: new Date(),
      });
    }

    res.json({
      success: true,
      message: 'Stock record updated',
      data: record,
    });
  })
);

// ─── DELETE /api/records/:id (Soft Delete) ───────────────────────────────────

router.delete(
  '/:id',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const record = await StockRecord.findById(req.params.id);
    if (!record || record.isDeleted) {
      return res.status(404).json({ success: false, message: 'Record not found' });
    }

    record.isDeleted = true;
    record.deletedAt = new Date();
    record.deletedBy = req.user._id;
    await record.save();

    res.json({
      success: true,
      message: 'Record deactivated. Data preserved in audit history.',
    });
  })
);

// ─── GET /api/records/monthly-summary ────────────────────────────────────────

router.get(
  '/monthly-summary',
  asyncHandler(async (req, res) => {
    const { year = new Date().getFullYear() } = req.query;

    const pipeline = [
      {
        $match: {
          dateString: { $gte: `${year}-01-01`, $lte: `${year}-12-31` },
          isDeleted: false,
        },
      },
      {
        $group: {
          _id: { month: { $substr: ['$dateString', 0, 7] } },
          totalSold: { $sum: '$soldToday' },
          totalAdded: { $sum: '$stockAdded' },
          recordCount: { $sum: 1 },
        },
      },
      { $sort: { '_id.month': 1 } },
    ];

    const summary = await StockRecord.aggregate(pipeline);
    res.json({ success: true, year, data: summary });
  })
);

module.exports = router;
