const prisma = require("../config/prisma");
const contentService = require("../services/ContentService");

exports.getAllModulesWithProgress = async (req, res) => {
  try {
    const data = await contentService.getModulesForUser(req.user.id, req.user.role);
    res.json({ success: true, modules: data });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

exports.createCorrectiveMaterial = async (req, res) => {
  try {
    const { conceptId, level, title, contentBody, codeExample } = req.body;
    const created = await prisma.correctiveMaterial.create({
      data: { conceptId: Number(conceptId), level, title, contentBody, codeExample }
    });
    res.status(201).json({ success: true, data: created });
  } catch (err) {
    res.status(400).json({ success: false, message: err.message });
  }
};