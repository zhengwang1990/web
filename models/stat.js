var mongoose = require("mongoose");

var statSchema = new mongoose.Schema({
  homepage: {
    type: Map,
    of: Number
  },
  // where each recent visit came from; entries older than SOURCE_DAYS (app.js) are removed
  sources: [{_id: false, city: String, time: Date}]
});

module.exports = mongoose.model("Stat", statSchema);
