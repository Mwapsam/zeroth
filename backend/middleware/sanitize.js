/*
 * Strips keys that start with "$" or contain "." from req.body, req.query and
 * req.params, so user input can never smuggle MongoDB operators such as
 * {"$ne": null} or {"$gt": ""} into a query or update.
 */
function clean(value, depth = 0) {
  if (depth > 10 || value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((v) => clean(v, depth + 1));
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.')) {
      delete value[key];
    } else {
      value[key] = clean(value[key], depth + 1);
    }
  }
  return value;
}

module.exports = function sanitizeInput(req, _res, next) {
  if (req.body) clean(req.body);
  if (req.params) clean(req.params);
  if (req.query) {
    // req.query may be a getter in some Express versions: clean in place.
    clean(req.query);
  }
  next();
};

module.exports.clean = clean;
