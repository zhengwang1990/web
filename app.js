var express        = require('express'),
    app            = express(),
    mongoose       = require('mongoose'),
    cookieParser   = require('cookie-parser'),
    methodOverride = require('method-override'),
    path           = require('path'),
    {formidable}   = require('formidable'),
    fs             = require('fs'),
    crypto         = require('crypto'),
    passport       = require('passport'),
    LocalStrategy  = require('passport-local'),
    session        = require('express-session'),
    moment         = require('moment-timezone'),
    {google}       = require('googleapis'),
    geoip          = require('geoip-lite'),
    cloudinary     = require('cloudinary').v2,
    ImageKit       = require('@imagekit/nodejs').default;

// seed & init
var seedDB = require('./seeds');
var initDB = require('./init');

// database
var Profile = require('./models/profile'),
    Info    = require('./models/info'),
    User    = require('./models/user'),
    Stat    = require('./models/stat');

mongoose.connect(process.env.MONGODB).catch(err => console.log(err));

// number of rows in the visit source chart
const MAX_SOURCES = 10;
// how many days of visit sources to keep; the admin page shows up to this many
const SOURCE_DAYS = 30;

app.use(express.urlencoded({extended: true}));
app.use(methodOverride('_method'));
app.use(express.static('public'));
// flash messages stored in the session (replaces the unmaintained connect-flash)
app.use(function(req, res, next) {
  req.flash = function(type, msg) {
    if (type && msg) {
      var msgs = req.session.flash = req.session.flash || {};
      return (msgs[type] = msgs[type] || []).push(...[].concat(msg));
    }
    // Only reading: don't touch the session when there are no messages, otherwise every
    // visitor would get a session that stays in memory.
    var saved = req.session.flash;
    if (!saved) return type ? [] : {};
    if (type) {
      var arr = saved[type] || [];
      delete saved[type];
      if (Object.keys(saved).length == 0) delete req.session.flash;
      return arr;
    }
    delete req.session.flash;
    return saved;
  };
  next();
});
app.use(cookieParser());

// passport configuration
app.use(session({
  // sessions live in memory and end with the process, so a new secret per start is fine
  secret: crypto.randomBytes(32).toString('hex'),
  resave: false,
  saveUninitialized: false
}));
app.use(passport.initialize());
app.use(passport.session());
app.use(express.json());
passport.use(new LocalStrategy(User.authenticate()));
passport.serializeUser(User.serializeUser());
passport.deserializeUser(User.deserializeUser());

// Image kit
var imagekit = new ImageKit({
    privateKey : process.env.IMAGEKIT_PRIVATE_KEY
});
cleanup_imagekit_folders();

//seedDB();
initDB().catch(err => console.log(err));

app.use(function(req, res, next) {
  res.locals.currentUser = req.user;
  res.locals.success = req.flash('success');
  res.locals.error = req.flash('error');
  next();
});

function isLoggedIn(req, res, next) {
  if (req.isAuthenticated()) {
    return next();
  }
  req.flash('error', '你需要登录才能进行操作');
  res.redirect('/login');
}

const poems = ['十年一觉扬州梦，赢得青楼薄幸名 --- 杜牧',
               '二十四桥明月夜，玉人何处教吹箫 --- 杜牧',
               '驰道杨花满御沟，红妆缦绾上青楼 --- 王昌龄',
               '香帏风动花入楼，高调鸣筝缓夜愁 --- 王昌龄',
               '罗襦宝带为君解，燕歌赵舞为君开 --- 卢照邻'];
const title = process.env.TITLE;
const header = process.env.HEADER;
// key for the access cookie; a new one per start means visitors re-enter the code after a restart
const access_key = crypto.randomBytes(32);

// The cookie depends on the access code, so changing the code also expires old cookies
function getAccessCookie(info) {
  return crypto.createHmac('sha256', access_key).update(String(info.access_code)).digest('hex');
}

// Reload geoip data in memory whenever the data files change
geoip.startWatchingDataUpdate(err => {
  if (err) console.log('geoip reload failed', err);
  else console.log('geoip data reloaded');
});

// The start script downloads fresh GeoLite data at startup; refresh it every 30 days.
// The updater runs as a child process so its memory use stays out of the server.
const GEOIP_UPDATE_INTERVAL = 30 * 24 * 60 * 60 * 1000;
let geoipLastUpdate = Date.now();
let geoipUpdating = false;
function updateGeoipData() {
  if (!process.env.GEOLITE_LICENSE) {
    console.log('GEOLITE_LICENSE not set, skipping geoip update');
    return;
  }
  if (geoipUpdating) return;
  geoipUpdating = true;
  console.log('Updating geoip data');
  const updater = require('child_process').spawn(process.execPath, [
    require.resolve('geoip-lite/scripts/updatedb.js'),
    'license_key=' + process.env.GEOLITE_LICENSE
  ], {stdio: ['ignore', 'ignore', 'inherit']});
  updater.on('close', code => {
    geoipUpdating = false;
    if (code === 0) {
      geoipLastUpdate = Date.now();
      console.log('geoip data update finished');
    } else {
      console.log('geoip data update failed with code ' + code);
    }
  });
}
// setInterval can't take 30 days (max ~24.8), so check daily
setInterval(() => {
  if (Date.now() - geoipLastUpdate >= GEOIP_UPDATE_INTERVAL) updateGeoipData();
}, 24 * 60 * 60 * 1000).unref();

// Behind proxies (Cloudflare, Coolify's Traefik), X-Forwarded-For is
// "client, proxy1, proxy2", so the visitor is the first entry, not the last.
function getIp(req) {
  return req.headers['cf-connecting-ip'] ||
         (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
         req.socket.remoteAddress;
}

const US_STATES = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California',
  CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', DC: 'District of Columbia',
  FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana',
  ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota',
  MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada',
  NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon',
  PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota',
  TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia',
  WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  PR: 'Puerto Rico'
};
const countryNames = new Intl.DisplayNames(['en'], {type: 'region'});

function getCountryName(code) {
  try {
    return countryNames.of(code);
  } catch (e) {
    return code;
  }
}

// Node reads headers as latin1, but Cloudflare sends place names in UTF-8 (e.g. "São Paulo")
function getUtf8Header(req, name) {
  var value = req.headers[name];
  return value && Buffer.from(value, 'latin1').toString('utf8');
}

// Where the visitor is: {country, state, city} names, without the unknown ones.
// Returns undefined if even the country is unknown.
function getLocation(req) {
  // Prefer Cloudflare's location. All but cf-ipcountry are only sent when "Add visitor location
  // headers" is on in Cloudflare (Rules > Settings > Managed Transforms).
  var country = req.headers['cf-ipcountry'];
  var region = req.headers['cf-region-code'];
  var state = getUtf8Header(req, 'cf-region');
  var city = getUtf8Header(req, 'cf-ipcity');
  if (country == 'XX' || country == 'T1') country = null;  // unknown, Tor
  if (!country || !city) {
    // fill in what is missing from geoip, unless it disagrees with Cloudflare
    var loc = geoip.lookup(getIp(req) || '');
    if (loc && (!country || country == loc.country) && (!region || region == loc.region)) {
      country = loc.country;
      region = loc.region;
      city = city || loc.city;
    }
  }
  if (!country) return;
  // geoip only has region codes, which mean little outside the US, so those are left out
  if (country == 'US' && US_STATES[region]) state = US_STATES[region];
  var location = {country: getCountryName(country)};
  if (state) location.state = state;
  if (city) location.city = city;
  return location;
}

function logRequest(req, message) {
  var ts = new Date(Date.now());
  var ip = getIp(req);
  console.log('[' + ts.toUTCString() + '] [' + ip + '] ' + message);
}

// homepage
app.get('/', async function(req, res) {
  logRequest(req, 'GET / is requested');
  var info = await Info.findOne({});
  var access_cookie = req.cookies['access'];
  if (!info.enable_access_code ||
      access_cookie == getAccessCookie(info)) {
    await renderHomePage(req, res, info);
  } else {
    if (access_cookie != null) {
      res.clearCookie('access');
    }
    renderAccessPage(req, res, info);
  }
});

app.post('/access', async function(req, res) {
  var info = await Info.findOne({});
  var access_code = req.body.access_code;
  if (access_code == info.access_code) {
    res.cookie('access', getAccessCookie(info), {maxAge: 21600000, httpOnly: true, sameSite: 'lax'});
  } else {
    req.flash('error', '验证码不正确');
  }
  res.redirect('/');
});

function renderAccessPage(req, res, info) {
  logRequest(req, 'Render access page');
  var poem = poems[Math.floor(Math.random()*poems.length)];
  res.render('access.ejs',
             {info: info, poem: poem, header: header, title: title});
}

async function renderHomePage(req, res, info) {
  // update stat
  updateStat(req).catch(err => console.log(err));
  var profiles = await Profile.find({});
  logRequest(req, 'Render home page');
  var poem = poems[Math.floor(Math.random()*poems.length)];
  res.render('index.ejs',
             {profiles: profiles, info: info, poem: poem,
              header: header, title: title});
}

async function updateStat(req) {
  var today = moment.tz('America/Los_Angeles').format('YYYY/MM/DD UTC');
  // atomic update, so simultaneous visits don't overwrite each other
  var update = {$inc: {['homepage.' + today]: 1}};
  var location = getLocation(req);
  if (location) {
    update.$push = {sources: {...location, time: new Date()}};
  }
  await Stat.updateOne({}, update);
  await Stat.updateOne({}, {$pull: {sources: {time: {$lt: daysAgo(SOURCE_DAYS)}}}});
}

function daysAgo(days) {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

// Visits per source over the last given days, most visits first. A source is the city,
// or the state if the city is unknown, or the country if the state is unknown too.
function getCityData(sources, days) {
  var cutoff = daysAgo(days);
  var places = new Map();     // full name ("Portland, Oregon") -> {label, data}
  sources.filter(s => s.time >= cutoff).forEach(function(s) {
    var label = s.city || s.state || s.country;
    var area = s.city && (s.state || s.country);
    var name = area ? label + ', ' + area : label;
    if (!places.has(name)) places.set(name, {label: label, data: 0});
    places.get(name).data++;
  });
  // show the full name only where the short one is ambiguous, e.g. New York city and state
  var labelCounts = new Map();
  places.forEach(p => labelCounts.set(p.label, (labelCounts.get(p.label) || 0) + 1));
  var cityData = Array.from(places, ([name, p]) =>
    ({label: labelCounts.get(p.label) > 1 ? name : p.label, data: p.data}));
  cityData.sort((a, b) => b.data - a.data);
  // show the top sources and group the rest
  if (cityData.length > MAX_SOURCES) {
    var rest = cityData.splice(MAX_SOURCES - 1);
    cityData.push({label: '其他', data: rest.reduce((sum, c) => sum + c.data, 0)});
  }
  return cityData;
}

// admin page
app.get('/admin', isLoggedIn, async function(req, res) {
  var profiles = await Profile.find({});
  var info = await Info.findOne({});
  var stat = await Stat.findOne({});
  var current = moment.tz('America/Los_Angeles').add(1, 'day');
  // [timestamp, visits] per day, oldest first; days without visits count as 0
  var visit = [];
  for(var i = 0; i < 365; i++) {
    var key = current.add(-1, 'day').format('YYYY/MM/DD UTC');
    visit.unshift([new Date(key).getTime(), stat.homepage.get(key) || 0]);
  }
  // skip the days before the first recorded visit
  var first = visit.findIndex(d => d[1] > 0);
  visit = first < 0 ? visit.slice(-30) : visit.slice(Math.min(first, visit.length - 30));
  res.render('admin.ejs',
             {profiles: profiles, info: info, visit: visit,
              title: title,
              cityData10: getCityData(stat.sources, 10),
              cityData30: getCityData(stat.sources, SOURCE_DAYS)});
});

// edit info GET form
app.get('/info_update', isLoggedIn, async function(req, res) {
  var info = await Info.findOne({});
  res.render('info_update.ejs', {info: info, title: title});
});

// update info PUT route
app.put('/info_update', isLoggedIn, async function(req, res) {
  var info = await Info.findOne({});
  req.body.info.show_notice = Boolean(req.body.info.show_notice);
  req.body.info.allow_like = Boolean(req.body.info.allow_like);
  req.body.info.allow_dislike = Boolean(req.body.info.allow_dislike);
  req.body.info.enable_access_code = Boolean(req.body.info.enable_access_code);
  req.body.info.enable_lastday = Boolean(req.body.info.enable_lastday);
  try {
    await info.updateOne(req.body.info);
    req.flash('success', '基本信息已保存');
  } catch (err) {
    console.log(err);
    req.flash('error', '保存失败，请重试');
  }
  res.redirect('/admin');
});

// create NEW profile GET form
app.get('/new', isLoggedIn, async function(req, res) {
  var info = await Info.findOne({});
  res.render('new.ejs', {title: title, info: info});
});

// create NEW profile post route
app.post('/new', isLoggedIn, async function(req, res) {
  if (req.body.profile.images) {
    req.body.profile.images = req.body.profile.images.split(';');
  } else {
    req.body.profile.images = [];
  }
  if (req.body.profile.videos) {
    req.body.profile.videos = req.body.profile.videos.split(';');
  } else {
    req.body.profile.videos = [];
  }
  await Profile.create(req.body.profile);
  res.redirect('admin');
});


const UPLOAD_DIR = './uploads';

function upload_to_cloudinary(res, form, format) {
  form.on('file', function(field, file) {
    var filepath = path.join(UPLOAD_DIR, path.basename(file.originalFilename));
    fs.rename(file.filepath, filepath, (err) => {
      if (err) {
        console.log(err);
        return res.status(500).send(err.message);
      }
      var date_str = new Date().toISOString().replace(/\T.+/, '').replace(/-/g, '');
      console.log('Uploading ' + filepath + ' to cloudinary');
      cloudinary.uploader.upload(
        filepath,
        {
          resource_type: format == 'jpg' ? 'image' : 'video',
          quality: 'auto:good',
          fetch_format: 'auto',
          format: format,
          folder: process.env.MEDIA_FOLDER + '/' + date_str
        },
        function(error, result) {
          if (error) {
            console.log(error);
            res.send(error.message);
          } else {
            res.send(result.secure_url);
          }
          fs.unlink(filepath, (err) => {
            if (err) {
              console.log(err);
            }
          });
        }
      );
    });
  });
}

function upload_to_imagekit(res, form, format) {
  form.on('file', function(field, file) {
    var filepath = path.join(UPLOAD_DIR, path.basename(file.originalFilename));
    fs.rename(file.filepath, filepath, (err) => {
      if (err) {
        console.log(err);
        return res.status(500).send(err.message);
      }
      var date_str = new Date().toISOString().replace(/\T.+/, '').replace(/-/g, '');
      const filename = path.basename(filepath);
      const tags = [date_str];
      console.log('Uploading ' + filepath + ' to imagekit');
      imagekit.files.upload({
        file: fs.createReadStream(filepath),
        fileName: filename,
        tags: tags,
        folder: process.env.MEDIA_FOLDER + '/' + date_str,
        isPublished: true,
      }).then(result => {
        res.send(result.url + '?fileId=' + result.fileId);
      }).catch(error => {
        console.log(error);
        res.send(error.message);
      }).finally(() => {
        fs.unlink(filepath, (err) => {
          if (err) {
            console.log(err);
          }
        });
      });
    });
  });
}

// upload file route
// ref: https://coligo.io/building-ajax-file-uploader-with-node/
app.post('/upload_image', isLoggedIn, function(req, res) {
  // create an incoming form object
  // single file per request, stored in the /uploads directory
  var form = formidable({uploadDir: UPLOAD_DIR, maxFiles: 1});

  // every time a file has been uploaded successfully
  if (process.env.IMAGE_PROVIDER.toUpperCase() == "IMAGEKIT") {
    upload_to_imagekit(res, form, 'jpg');
  } else {
    upload_to_cloudinary(res, form, 'jpg');
  }

  // parse the incoming request containing the form data
  form.parse(req).catch(err => {
    console.log(err);
    if (!res.headersSent) res.status(400).send(err.message);
  });
});

app.post('/upload_video', isLoggedIn, function(req, res) {
  // create an incoming form object
  // single file per request, stored in the /uploads directory
  var form = formidable({uploadDir: UPLOAD_DIR, maxFiles: 1});

  // every time a file has been uploaded successfully
  if (process.env.VIDEO_PROVIDER.toUpperCase() == "IMAGEKIT") {
    upload_to_imagekit(res, form, 'mp4');
  } else {
    upload_to_cloudinary(res, form, 'mp4');
  }

  // parse the incoming request containing the form data
  form.parse(req).catch(err => {
    console.log(err);
    if (!res.headersSent) res.status(400).send(err.message);
  });
});

app.post('/delete_asset', isLoggedIn, function(req, res) {
  delete_asset(req.body.url, req.body.type);
  res.sendStatus(204);
});

// Legacy code, currently not used: createFile (Google Drive) and createVideo (YouTube)
// below are not called anywhere. Kept, with the googleapis package, for possible future use.

// [Deprecated] Create file in Google Drive
async function createFile(auth, filename, filepath, res) {
  const filesize = fs.statSync(filepath).size;
  const drive = google.drive({version: 'v3', auth});
  const google_res = await drive.files.create({
    requestBody: {
      name: filename,
      parents: [process.env.DRIVE_DIR]
    },
    media: {
      body: fs.createReadStream(filepath)
    }
  });
  res.send('https://drive.google.com/uc?id='+google_res.data.id)
  fs.unlink(filepath, (err) => {
    if (err) {
      console.log(err);
    }
  });
}


// [Deprecated] Upload video to Youtube
async function createVideo(auth, filename, filepath, res) {
  const filesize = fs.statSync(filepath).size;
  const youtube = google.youtube({version: 'v3', auth});
  const google_res = await youtube.videos.insert({
    part: 'id,snippet,status',
    notifySubscribers: false,
    requestBody: {
      snippet: {
        title: process.env.USERNAME + '-video',
      },
      status: {
        privacyStatus: 'public'
      }
    },
    media: {
      body: fs.createReadStream(filepath)
    }
  });
  res.send('https://www.youtube.com/embed/'+google_res.data.id)
  fs.unlink(filepath, (err) => {
    if (err) {
      console.log(err);
    }
  });
}

// edit profile GET form
app.get('/edit/:id', isLoggedIn, async function(req, res) {
  var profile = await Profile.findById(req.params.id);
  if (!profile) return res.redirect('/admin');
  var info = await Info.findOne({});
  res.render('edit.ejs', {profile: profile, title: title, info: info});
});

function delete_asset(url, resource_type) {
  if (url.includes('imagekit')) {
    delete_imagekit_asset(url, resource_type);
  } else {
    delete_cloudinary_asset(url, resource_type);
  }
}

function delete_cloudinary_asset(url, resource_type) {
  var pos = url.indexOf(process.env.MEDIA_FOLDER);
  var public_id = url.substring(pos).split('.').slice(0, -1).join('.');
  console.log('Deleting ' + public_id + ', resource type ' + resource_type);
  cloudinary.uploader.destroy(public_id, {resource_type: resource_type}).then(result => console.log(result)).catch(error => console.error('Error', error));
}

function delete_imagekit_asset(url, resource_type) {
  var fields = url.split('?fileId=');
  if (fields.length > 1) {
    var fileId = fields[1];
    var fileName = fields[0].split('/').slice(-3).join('/');
    console.log(`Deleting ${fileName} with ID ${fileId}`);
    imagekit.files.delete(fileId).then(result => console.log(`Deleted ${fileName}`)).catch(error => console.error('Error:', error));
  }
}

async function cleanup_imagekit_folders() {
  var date_str = new Date().toISOString().replace(/\T.+/, '').replace(/-/g, '');
  imagekit.assets.list({
    'path': process.env.MEDIA_FOLDER,
    'fileType': 'all',
    'type': 'folder',
  }).then(results => {
    results.forEach(result => {
      if (result.name == date_str) {
        // Do not delete today's folder in case an uploading is running
        return;
      }
      var folder_name = process.env.MEDIA_FOLDER + '/' + result.name;
      imagekit.assets.list({
        'path': folder_name,
        'fileType': 'all',
        'type': 'all',
      }).then(files => {
        if (files.length === 0) {
          imagekit.folders.delete({folderPath: folder_name})
            .then(result => console.log(`Folder ${folder_name} deleted`))
            .catch(error => console.error(`Error deleting ${folder_name}`, error));
        } else {
          console.log(`Folder ${folder_name} has ${files.length} files`)
        }
      }).catch(error => console.error(`Error listing ${folder_name}`, error));
    });
  }).catch(error => console.error(`Error listing ${process.env.MEDIA_FOLDER}`, error));
}

// update profile PUT route
app.put('/:id', isLoggedIn, async function(req, res) {
  if (req.body.profile.images) {
    req.body.profile.images = req.body.profile.images.split(';');
  } else {
    req.body.profile.images = [];
  }
  if (req.body.profile.videos) {
    req.body.profile.videos = req.body.profile.videos.split(';');
  } else {
    req.body.profile.videos = [];
  }
  var profile = await Profile.findById(req.params.id);
  if (!profile) return res.redirect('/admin');
  var name = profile.name;
  if (req.body.profile.name != name) {
    req.body.profile.likes = 0;
    req.body.profile.dislikes = 0;
  }
  profile.images.forEach((image) => {
    if (!req.body.profile.images.includes(image)) {
      delete_asset(image, 'image');
    }
  });
  profile.videos.forEach((video) => {
    if (!req.body.profile.videos.includes(video)) {
      delete_asset(video, 'video');
    }
  });
  await Profile.findByIdAndUpdate(req.params.id, req.body.profile);
  res.redirect('/admin#' + String(req.params.id));
});

// update profile likes or dislikes
app.put('/:id/thumbs/:action', function(req, res) {
  var inc = {};
  if (req.params.action == 'like') {
    inc.likes = 1;
  }
  if (req.params.action == 'dislike') {
    inc.dislikes = 1;
  }
  if (Object.keys(inc).length > 0) {
    Profile.findByIdAndUpdate(req.params.id, {$inc: inc})
      .catch(err => console.log(err));
  }
  res.send(null);
});

// destroy profile DELETE route
app.delete('/:id', isLoggedIn, async function(req, res) {
  var profile = await Profile.findByIdAndDelete(req.params.id);
  if (profile) {
    profile.images.forEach((image) => delete_asset(image, 'image'));
    profile.videos.forEach((video) => delete_asset(video, 'video'));
  }
  res.redirect('/admin');
});

// show login form
app.get('/login', function(req, res) {
  if (req.isAuthenticated()) {
    res.redirect('/admin');
  } else {
    res.render('login.ejs', {title: title});
  }
});

// handling login logic
app.post('/login', passport.authenticate('local',
                                         {
                                           successRedirect: '/admin',
                                           failureRedirect: '/login',
                                           failureFlash: '用户名或密码不正确'
                                         }), function(req, res) {});

// logout route
app.get('/logout', function(req, res) {
  req.logout(err => {
    if (err) {
      console.log(err);
    }
    req.flash('success', '你已经退出登录');
    res.redirect('/');
  });
});


if (module === require.main) {
  // Start the server
  // [START server]
  const server = app.listen(process.env.PORT || 8080, () => {
    const port = server.address().port;
    console.log(`App listening on port ${port}`);
  });
  // [END server]
}
