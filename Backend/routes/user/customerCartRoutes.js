const router = require('express').Router();
const { randomUUID } = require('crypto');
const Cart = require('../../models/cart');
const Product = require('../../models/product');
const User = require('../../models/user');
const GuestCart = require('../../models/guestCart');
const sequelize = require('../../config/database');
const auth = require('../../middleware/userAuthMiddleware');
const { createCheckoutSession } = require('../../controllers/register/cartController');
const { getUPSRatesHandler } = require('../../controllers/register/ratesController');
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);
router.use(auth(), (req,res,next) => req.user.role === 'user' ? next() : res.sendStatus(403));

const items = (userId, transaction) => Cart.findAll({
  where: { userId }, include: [{ model: Product, as: 'product', required: true }], transaction,
});
router.post('/items', wrap(async (req,res) => {
  const rows = await items(req.user.id);
  res.json({ cartDetails: rows.map(({ product: p, quantity }) => ({
    id: p.id, name: p.name, price: Number(p.price), quantity, thumbnail: p.thumbnail,
    weight: p.weight, length: p.length, width: p.width, height: p.height, unit: p.unit,
    maxQuantity: p.quantity,
  })) });
}));
async function change(req,res,remove=false) {
  const productId = Number(req.body.productId);
  const quantity = remove ? 0 : Number(req.body.quantity);
  if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(quantity) || quantity < 0) {
    return res.status(400).json({ message: 'Invalid product or quantity.' });
  }
  await sequelize.transaction(async transaction => {
    await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
    const where = { userId: req.user.id, productId };
    if (!quantity) return Cart.destroy({ where, transaction });
    const product = await Product.findByPk(productId, { transaction });
    if (!product || quantity > Number(product.quantity)) throw Object.assign(new Error('Quantity unavailable.'), { status: 400 });
    const row = await Cart.findOne({ where, transaction });
    if (row) await row.update({ quantity }, { transaction });
    else await Cart.create({ ...where, quantity }, { transaction });
  });
  res.json({ success: true });
}
router.post('/add-guest-cart', wrap((req,res) => change(req,res)));
router.post('/delete-cart-item', wrap((req,res) => change(req,res,true)));

// Account cart is independent of the local guest key. Use a private, immutable
// checkout snapshot so the existing connected-account Stripe flow can fulfill it.
router.post('/create-checkout-session', wrap(async (req,res) => {
  const metadata = req.body.metadata || {};
  if (metadata.hasAcceptedPrivacy !== true || metadata.hasAcceptedTermsOfService !== true) return res.status(400).json({ message: 'Accept the checkout terms.' });
  const { receiverZip, selectedService, selectedCarrier } = metadata;
  const shipperZip = process.env.SHIPPER_ZIP;
  if (!/^\d{5}$/.test(shipperZip || '')) return res.status(503).json({ message: 'Account checkout shipping is not configured.' });
  if (!/^\d{5}$/.test(receiverZip || '') || selectedCarrier !== 'UPS' || typeof selectedService !== 'string') return res.status(400).json({ message: 'Select a valid UPS shipping quote.' });
  const rows = await items(req.user.id);
  if (!rows.length) return res.status(400).json({ message: 'Cart is empty.' });
  const dimensions = { length: 0, width: 0, height: 0 };
  let weight = 0;
  for (const row of rows) {
    const p = row.product;
    weight += Number(p.weight || 0) * row.quantity;
    dimensions.length += Number(p.length || 0) * row.quantity;
    dimensions.width = Math.max(dimensions.width, Number(p.width || 0));
    dimensions.height = Math.max(dimensions.height, Number(p.height || 0));
  }
  // Re-quote from server-owned product data, never trust a browser-supplied price.
  let rates, status = 200;
  const response = { status(n) { status = n; return this; }, json(value) { rates = value; return this; } };
  await getUPSRatesHandler({ body: { shipperZip, receiverZip, weight, dimensions } }, response);
  const rate = status === 200 && rates?.ups?.find(r => r.serviceName === selectedService);
  if (!rate || !Number.isFinite(Number(rate.cost)) || Number(rate.cost) < 0 ||
      Math.round(Number(rate.cost)*100) !== Math.round(Number(metadata.shippingCost)*100)) {
    return res.status(409).json({ message: 'The shipping quote changed. Return to your cart and refresh delivery rates.' });
  }
  const sessionId = 'snapshot_' + randomUUID();
  const fingerprint = list => JSON.stringify(list.map(r => [r.productId, r.quantity, Number(r.product.price)]).sort((a,b)=>a[0]-b[0]));
  await sequelize.transaction(async transaction => {
    await User.findByPk(req.user.id, { transaction, lock: transaction.LOCK.UPDATE });
    const current = await items(req.user.id, transaction);
    if (fingerprint(current) !== fingerprint(rows)) throw Object.assign(new Error('Cart changed. Review it again.'), { status: 409 });
    for (const row of current) {
      const p = row.product;
      await GuestCart.create({ sessionId, productId: p.id, quantity: row.quantity, price: p.price,
        thumbnail: p.thumbnail, weight: p.weight, length: p.length, width: p.width, height: p.height,
        unit: p.unit, selectedCarrier: 'UPS', selectedService, shippingCost: Number(rate.cost) }, { transaction });
    }
  });
  req.body = { sessionId, metadata };
  return createCheckoutSession(req,res);
}));
router.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if ([400,409].includes(error.status)) return res.status(error.status).json({ message: error.message });
  console.error('Customer cart request failed:', error.name);
  return res.status(500).json({ message: 'Unable to complete cart request.' });
});
module.exports = router;
