module.exports = {
  join: (...p) => p.filter(x => x && x !== '..' && x !== '.' && x !== 'data').join('/') || 'db.json',
  dirname: p => String(p).split('/').slice(0, -1).join('/'),
};
