/**
 * Stock Items Routes (Master Data)
 * GET    /api/items          - List all items
 * POST   /api/items          - Create new item
 * GET    /api/items/:id      - Get single item
 * PUT    /api/items/:id      - Update item
 * DELETE /api/items/:id      - Soft delete item
 */

const express = require('express');
const { body, query, validationResult } = require('express-validator');
const { StockItem, StockRecord } = require('../models/Stock');
const { protect, authorize } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// All routes require authentication
router.use(protect);

// ─── GET /api/items ──────────────────────────────────────────────────────────

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { search, category, includeDeleted } = req.query;

    const filter = {};

    // Viewers and managers don't see deleted items by default
    if (includeDeleted !== 'true' || req.user.role !== 'admin') {
      filter.isDeleted = false;
    }

    if (search) {
      filter.$or = [
        { itemName: { $regex: search, $options: 'i' } },
        { itemCode: { $regex: search, $options: 'i' } },
      ];
    }

    if (category) {
      filter.category = { $regex: category, $options: 'i' };
    }

    const items = await StockItem.find(filter)
      .populate('createdBy', 'username fullName')
      .sort({ itemName: 1 });

    // Get distinct categories for filter UI
    const categories = await StockItem.distinct('category', { isDeleted: false });

    res.json({
      success: true,
      count: items.length,
      categories,
      data: items,
    });
  })
);

// ─── POST /api/items ─────────────────────────────────────────────────────────

router.post(
  '/',
  authorize('admin', 'manager'),
  [
    body('itemName').trim().notEmpty().withMessage('Item name is required'),
    body('category').optional().trim(),
    body('unit').optional().trim(),
    body('minimumStock').optional().isInt({ min: 0 }).withMessage('Minimum stock must be a non-negative integer'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const { itemName, itemCode, category, unit, description, minimumStock } = req.body;

    // Check for duplicate item name (case-insensitive)
    const existing = await StockItem.findOne({
      itemName: { $regex: `^${itemName}$`, $options: 'i' },
      isDeleted: false,
    });

    if (existing) {
      return res.status(409).json({
        success: false,
        message: `An item named "${itemName}" already exists.`,
      });
    }

    const item = await StockItem.create({
      itemName,
      itemCode,
      category: category || 'General',
      unit: unit || 'pcs',
      description,
      minimumStock: minimumStock || 0,
      createdBy: req.user._id,
    });

    res.status(201).json({
      success: true,
      message: 'Stock item created successfully',
      data: item,
    });
  })
);

// ─── GET /api/items/:id ──────────────────────────────────────────────────────

router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const item = await StockItem.findById(req.params.id).populate('createdBy', 'username fullName');

    if (!item) {
      return res.status(404).json({ success: false, message: 'Stock item not found' });
    }

    // Get recent records for this item
    const recentRecords = await StockRecord.find({ item: item._id, isDeleted: false })
      .sort({ date: -1 })
      .limit(30);

    res.json({
      success: true,
      data: item,
      recentRecords,
    });
  })
);

// ─── PUT /api/items/:id ──────────────────────────────────────────────────────

router.put(
  '/:id',
  authorize('admin', 'manager'),
  [
    body('itemName').optional().trim().notEmpty().withMessage('Item name cannot be empty'),
    body('minimumStock').optional().isInt({ min: 0 }).withMessage('Minimum stock must be non-negative'),
  ],
  asyncHandler(async (req, res) => {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ success: false, message: errors.array()[0].msg });
    }

    const item = await StockItem.findById(req.params.id);
    if (!item || item.isDeleted) {
      return res.status(404).json({ success: false, message: 'Stock item not found' });
    }

    const allowedUpdates = ['itemName', 'itemCode', 'category', 'unit', 'description', 'minimumStock'];
    allowedUpdates.forEach((field) => {
      if (req.body[field] !== undefined) {
        item[field] = req.body[field];
      }
    });

    await item.save();

    res.json({
      success: true,
      message: 'Stock item updated successfully',
      data: item,
    });
  })
);

// ─── DELETE /api/items/:id (Soft Delete) ─────────────────────────────────────

router.delete(
  '/:id',
  authorize('admin'),
  asyncHandler(async (req, res) => {
    const item = await StockItem.findById(req.params.id);

    if (!item || item.isDeleted) {
      return res.status(404).json({ success: false, message: 'Stock item not found' });
    }

    // Soft delete only - preserve all history
    item.isDeleted = true;
    item.deletedAt = new Date();
    item.deletedBy = req.user._id;
    await item.save();

    res.json({
      success: true,
      message: 'Stock item deactivated. All historical records preserved.',
    });
  })
);

module.exports = router;
