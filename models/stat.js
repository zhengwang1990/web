var mongoose = require("mongoose");

var statSchema = new mongoose.Schema({
  homepage: {
    type: Map,
    of: Number
  },
  // where each recent visit came from; entries older than SOURCE_DAYS (app.js) are removed.
  // Unknown fields are missing. Entries from before country and state were added only have
  // city, which holds the state or country name.
  sources: [{_id: false, country: String, state: String, city: String, time: Date}]
});

module.exports = mongoose.model("Stat", statSchema);
