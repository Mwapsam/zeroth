/** Escapes user input for safe use inside a RegExp / $regex (prevents ReDoS and regex injection). */
module.exports = function escapeRegex(input) {
  return String(input == null ? '' : input).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
};
