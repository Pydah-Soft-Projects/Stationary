const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const mongoose = require('mongoose');
const { connectDB } = require('../config/db');

async function migrate() {
  await connectDB();
  const db = mongoose.connection.db;
  const productsCol = db.collection('products');
  const settingsCol = db.collection('settings');

  // 1. Fabric-grouped products -> gstPercent: 5, unset group
  const fabricResult = await productsCol.updateMany(
    { group: { $regex: /^\s*fabric\s*$/i } },
    { $set: { gstPercent: 5 }, $unset: { group: '' } }
  );

  // 2. Remaining products (non-fabric) -> gstPercent: 0, unset group
  const otherResult = await productsCol.updateMany(
    {
      $or: [
        { group: { $exists: true } },
        { gstPercent: { $exists: false } },
      ],
    },
    { $set: { gstPercent: 0 }, $unset: { group: '' } }
  );

  // 3. Remove productGroups from settings
  const settingsResult = await settingsCol.updateMany(
    { productGroups: { $exists: true } },
    { $unset: { productGroups: '' } }
  );

  console.log('Migration complete:');
  console.log(`- Fabric products set to 5% GST: ${fabricResult.modifiedCount} (matched: ${fabricResult.matchedCount})`);
  console.log(`- Remaining products set to 0% GST: ${otherResult.modifiedCount} (matched: ${otherResult.matchedCount})`);
  console.log(`- Settings documents cleaned (productGroups unset): ${settingsResult.modifiedCount}`);

  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
