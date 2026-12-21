const Message = require('../../models/messages');
const Thread = require('../../models/threads');
const { Op } = require('sequelize');
const { randomUUID } = require('crypto');
const sequelize = require('../../config/database');
const owner = email => ({ [Op.or]: [{ senderEmail: email }, { receiverEmail: email }] });
const findOwned = (req, threadId, transaction) => Thread.findOne({
  where: { ...owner(req.user.email), ...(threadId ? { threadId } : {}) },
  order: [['id','ASC']], transaction,
});
exports.getThreadId = async (req,res) => {
  try {
    const thread = await findOwned(req);
    return thread ? res.json({ threadId: thread.threadId }) : res.status(404).json({ message: 'No thread found.' });
  } catch { return res.status(500).json({ message: 'Unable to load conversation.' }); }
};
exports.sendInAppMessage = async (req,res) => {
  const { messageBody, threadId } = req.body;
  if (typeof messageBody !== 'string' || !messageBody.trim() || messageBody.length > 10000) return res.status(400).json({ message: 'Enter a valid message.' });
  try {
    const id = await sequelize.transaction(async transaction => {
      let thread = await findOwned(req, threadId, transaction);
      if (threadId && !thread) return null;
      if (!thread) [thread] = await Thread.findOrCreate({
        where: { senderEmail: req.user.email, receiverEmail: null },
        defaults: { threadId: randomUUID() }, transaction,
      });
      await Message.create({ threadId: thread.threadId, senderUsername: req.user.username,
        receiverUsername: null, messageBody: messageBody.trim() }, { transaction });
      return thread.threadId;
    });
    return id ? res.json({ message: 'Message sent successfully', threadId: id }) : res.status(404).json({ message: 'Thread not found.' });
  } catch { return res.status(500).json({ message: 'Unable to send message.' }); }
};
exports.fetchMessagesByThreadId = async (req,res) => {
  const { threadId } = req.query;
  if (typeof threadId !== 'string' || !threadId) return res.status(400).json({ message: 'Thread ID required.' });
  try {
    if (!await findOwned(req,threadId)) return res.status(404).json({ message: 'Thread not found.' });
    const messages = await Message.findAll({ where: { threadId },
      attributes: ['id','messageBody','senderUsername','receiverUsername','createdAt'], order: [['createdAt','ASC']] });
    return res.json({ messages });
  } catch { return res.status(500).json({ message: 'Unable to load messages.' }); }
};
exports.getRolesByThreadId = async (req,res) => {
  try {
    if (!await findOwned(req,req.params.threadId)) return res.status(404).json({ message: 'Thread not found.' });
    return res.json({ senderRole: 'user', receiverRole: 'admin' });
  } catch { return res.status(500).json({ message: 'Unable to load conversation.' }); }
};
