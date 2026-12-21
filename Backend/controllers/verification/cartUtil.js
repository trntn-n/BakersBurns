const Cart = require('../../models/cart');
const GuestCart = require('../../models/guestCart');
const User = require('../../models/user');
const sequelize = require('../../config/database');

const mergeGuestCartToUserCart = async (guestSessionId, userId) => {
  if (typeof guestSessionId !== 'string' || !/^guest_[a-zA-Z0-9_-]{1,240}$/.test(guestSessionId)) return;
  await sequelize.transaction(async transaction => {
    await User.findByPk(userId, { transaction, lock: transaction.LOCK.UPDATE });
    const guestItems = await GuestCart.findAll({ where: { sessionId: guestSessionId }, transaction, lock: transaction.LOCK.UPDATE });
    for (const item of guestItems) {
      const existing = await Cart.findOne({ where: { userId, productId: item.productId }, transaction, lock: transaction.LOCK.UPDATE });
      if (existing) {
        existing.quantity = Number(existing.quantity) + Number(item.quantity);
        await existing.save({ transaction });
      } else {
        await Cart.create({ userId, productId: item.productId, quantity: item.quantity }, { transaction });
      }
    }
    await GuestCart.destroy({ where: { sessionId: guestSessionId }, transaction });
  });
};
module.exports = { mergeGuestCartToUserCart };
