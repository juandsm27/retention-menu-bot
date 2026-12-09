const { createApp } = require('../src/server');
const store = require('../src/db');
const retention = require('../src/retention');
const fs = require('fs');
window.RMB = { createApp, store, retention, resetFiles: fs._reset };
