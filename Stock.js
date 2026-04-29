/**
 * Stock Models
 * 
 * StockItem: Master record for each product
 * StockRecord: Daily stock entries (immutable history)
 * 
 * Design principle: Records are NEVER hard-deleted.
 * Soft delete (isDeleted flag) preserves 20+ year history.
 */

const mongoose = require('mongoose');

// ─── Stock Item (Master) ────────────────────────────────────────────────────

const stockItemSchema = new mongoose.Schema(
  {
    itemName: {
      type: String,
      required: [true, 'Item name is required'],
      trim: true,
      maxlength: [200, 'Item name cannot exceed 200 characters'],
    },
    itemCode: {
      type: String,
      trim: true,
      uppercase: true,
      maxlength: [50, 'Item code cannot exceed 50 characters'],
    },
    category: {
      type: String,
      trim: true,
      maxlength: [100, 'Category cannot exceed 100 characters'],
      default: 'General',
    },
    unit: {
      type: String,
      trim: true,
      default: 'pcs',
      maxlength: [20, 'Unit cannot exceed 20 characters'],
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, 'Description cannot exceed 500 characters'],
    },
    minimumStock: {
      type: Number,
      default: 0,
      min: [0, 'Minimum stock cannot be negative'],
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // Latest stock quantity (denormalized for performance)
    currentStock: {
      type: Number,
      default: 0,
      min: [0, 'Stock cannot be negative'],
    },
    lastUpdated: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes for performance
stockItemSchema.index({ itemName: 'text', itemCode: 'text' }); // Full-text search
stockItemSchema.index({ isDeleted: 1, category: 1 });
stockItemSchema.index({ createdAt: 1 });

// ─── Stock Record (Daily Entry) ─────────────────────────────────────────────

const stockRecordSchema = new mongoose.Schema(
  {
    item: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'StockItem',
      required: [true, 'Stock item reference is required'],
    },
    // Denormalized for historical accuracy (even if item name changes later)
    itemName: {
      type: String,
      required: true,
      trim: true,
    },
    date: {
      type: Date,
      required: [true, 'Date is required'],
    },
    // Stored as YYYY-MM-DD string for easy querying
    dateString: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date string must be in YYYY-MM-DD format'],
    },
    openingStock: {
      type: Number,
      required: [true, 'Opening stock is required'],
      min: [0, 'Opening stock cannot be negative'],
    },
    soldToday: {
      type: Number,
      required: [true, 'Sold today quantity is required'],
      min: [0, 'Sold quantity cannot be negative'],
    },
    stockAdded: {
      type: Number,
      default: 0,
      min: [0, 'Added stock cannot be negative'],
    },
    endOfDayStock: {
      type: Number,
      required: true,
      min: [0, 'End of day stock cannot be negative'],
    },
    notes: {
      type: String,
      trim: true,
      maxlength: [500, 'Notes cannot exceed 500 characters'],
    },
    // Soft delete
    isDeleted: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
    },
    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // Audit trail
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    // Version for optimistic concurrency
    __v: { type: Number, select: false },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// ─── Compound Indexes (critical for performance over 20 years) ──────────────

// Primary query: get records for an item on a date
stockRecordSchema.index({ item: 1, dateString: 1 }, { unique: true });

// Date range queries (most common)
stockRecordSchema.index({ dateString: 1, isDeleted: 1 });

// Item history
stockRecordSchema.index({ item: 1, date: -1, isDeleted: 1 });

// Monthly/yearly aggregation
stockRecordSchema.index({ item: 1, date: 1 });

// ─── Pre-save: Calculate endOfDayStock ──────────────────────────────────────

stockRecordSchema.pre('save', function (next) {
  // endOfDayStock = openingStock + stockAdded - soldToday
  this.endOfDayStock = this.openingStock + (this.stockAdded || 0) - this.soldToday;
  
  if (this.endOfDayStock < 0) {
    return next(new Error(`Cannot sell more than available stock. Available: ${this.openingStock + (this.stockAdded || 0)}, Attempting to sell: ${this.soldToday}`));
  }
  
  // Sync dateString from date
  if (this.date) {
    const d = new Date(this.date);
    this.dateString = d.toISOString().split('T')[0];
  }
  
  next();
});

const StockItem = mongoose.model('StockItem', stockItemSchema);
const StockRecord = mongoose.model('StockRecord', stockRecordSchema);

module.exports = { StockItem, StockRecord };
