/**
 * Database Seed Script
 * Creates default admin user and sample stock items
 * 
 * Run: node seed.js
 */

require('dotenv').config();
const mongoose = require('mongoose');
const User = require('./models/User');
const { StockItem, StockRecord } = require('./models/Stock');

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/stockflow';

const sampleItems = [
  { itemName: 'Ballpoint Pen', category: 'Stationery', unit: 'pcs', minimumStock: 10 },
  { itemName: 'A4 Paper Ream', category: 'Stationery', unit: 'reams', minimumStock: 5 },
  { itemName: 'Stapler', category: 'Stationery', unit: 'pcs', minimumStock: 2 },
  { itemName: 'Notebook (A5)', category: 'Stationery', unit: 'pcs', minimumStock: 20 },
  { itemName: 'Whiteboard Marker', category: 'Stationery', unit: 'pcs', minimumStock: 15 },
  { itemName: 'Printer Toner', category: 'Electronics', unit: 'cartridges', minimumStock: 3 },
  { itemName: 'USB Drive 32GB', category: 'Electronics', unit: 'pcs', minimumStock: 5 },
  { itemName: 'Hand Sanitizer 500ml', category: 'Hygiene', unit: 'bottles', minimumStock: 10 },
];

async function seed() {
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ Connected to MongoDB');

    // Create admin user
    const existingAdmin = await User.findOne({ username: 'admin' });
    if (!existingAdmin) {
      await User.create({
        username: process.env.DEFAULT_ADMIN_USERNAME || 'admin',
        password: process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123',
        fullName: 'System Administrator',
        role: 'admin',
      });
      console.log('✅ Admin user created');
      console.log(`   Username: ${process.env.DEFAULT_ADMIN_USERNAME || 'admin'}`);
      console.log(`   Password: ${process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123'}`);
    } else {
      console.log('ℹ️  Admin user already exists');
    }

    // Create sample stock items
    const admin = await User.findOne({ username: 'admin' });
    
    for (const itemData of sampleItems) {
      const existing = await StockItem.findOne({ itemName: itemData.itemName });
      if (!existing) {
        const item = await StockItem.create({ ...itemData, createdBy: admin._id });
        
        // Create initial stock record for today
        const today = new Date().toISOString().split('T')[0];
        const openingStock = Math.floor(Math.random() * 50) + 10;
        const soldToday = Math.floor(Math.random() * 5);
        
        await StockRecord.create({
          item: item._id,
          itemName: item.itemName,
          date: new Date(),
          dateString: today,
          openingStock,
          soldToday,
          stockAdded: 0,
          endOfDayStock: openingStock - soldToday,
          createdBy: admin._id,
        });
      }
    }

    console.log('✅ Sample stock items and records created');
    console.log('\n🎉 Seeding complete! You can now start the server.');
    
  } catch (error) {
    console.error('❌ Seed error:', error.message);
  } finally {
    await mongoose.connection.close();
    console.log('📴 Database connection closed');
  }
}

seed();
