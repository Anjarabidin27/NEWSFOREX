const { createRequestHandler, getDefaultDataDir } = require('../server');

const handler = createRequestHandler(getDefaultDataDir());

module.exports = (req, res) => handler(req, res);
