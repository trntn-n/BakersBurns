const User = require('../../models/user');
const EventReservation = require('../../models/eventReservation');
const Event = require('../../models/events');
const Occurrence = require('../../models/eventOccurrence');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');

exports.profile = async (req, res) => {
  const user = await User.findByPk(req.user.id, { attributes: [
    'id', 'username', 'email', 'phoneNumber', 'isOptedInForPromotions', 'isOptedInForEmailUpdates'
  ] });
  res.json({ user });
};
exports.preferences = async (req, res) => {
  const { phoneNumber, isOptedInForPromotions, isOptedInForEmailUpdates } = req.body;
  if (typeof phoneNumber !== 'string' || phoneNumber.length > 40 ||
      typeof isOptedInForPromotions !== 'boolean' || typeof isOptedInForEmailUpdates !== 'boolean') {
    return res.status(400).json({ message: 'Invalid account preferences.' });
  }
  const user = await User.findByPk(req.user.id);
  await user.update({ phoneNumber, isOptedInForPromotions, isOptedInForEmailUpdates });
  res.json({ success: true });
};
exports.password = async (req, res) => {
  const { currentPassword, newPassword } = req.body;
  if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' ||
      newPassword.length < 12 || Buffer.byteLength(newPassword) > 72) {
    return res.status(400).json({ message: 'Choose a new password with at least 12 characters and at most 72 bytes.' });
  }
  const user = await User.findByPk(req.user.id);
  if (!user?.password || !(await bcrypt.compare(currentPassword, user.password))) {
    return res.status(403).json({ message: 'Current password is incorrect.' });
  }
  await user.update({ password: await bcrypt.hash(newPassword, 12) });
  res.json({ success: true });
};
exports.reservations = async (req, res) => {
  // Include legacy guest reservations only for the current verified account email.
  const user = await User.findByPk(req.user.id, { attributes: ['id','email','isVerified'] });
  const where = user?.isVerified ? { [Op.or]: [{userId: req.user.id}, {userId: null, purchaserEmail: user.email}] } : {userId:req.user.id};
  const rows = await EventReservation.findAll({ where, order: [['createdAt', 'DESC']] });
  const reservations = await Promise.all(rows.map(async row => {
    const [event, occurrence] = await Promise.all([Event.findByPk(row.eventId), Occurrence.findByPk(row.occurrenceId)]);
    return { id: row.id, eventId: row.eventId, name: event?.name || 'Event', occurrenceDate: occurrence?.occurrenceDate,
      quantity: row.quantity, status: row.status, total: row.quantity * row.unitAmount / 100 };
  }));
  res.json({ reservations });
};
