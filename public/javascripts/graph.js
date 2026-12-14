$(document).ready(function () {

  // On phones the charts are drawn at the size they had when the page was laid out
  // 980px wide and scaled to the screen (see graph.css), so scale points and lines too.
  var scale = window.innerWidth < 576 ? window.innerWidth / 980 : 1;
  // flot picks the number of ticks from the drawing size; use the unscaled size.
  var xticks = 0.3 * Math.sqrt($('#graph-30day').width() / scale);
  var yticks = 0.3 * Math.sqrt($('#graph-30day').height() / scale);

  var data_30day = [{color: data_alltime[0].color, data: []}];
  var current = new Date();
  var today = new Date(current.getFullYear()+'/'+(current.getMonth()+1)+'/'+current.getDate()+' UTC').getTime();
  data_alltime[0].data.forEach(function (d) {
    if ((today - d[0]) < 86400000 * 30) {
      data_30day[0].data.push(d);
    }
  });
  var radius_alltime = Math.max(Math.min(5, 5*30/data_alltime[0].data.length), 1);
  var min_tick_size = Math.max(Math.floor(data_alltime[0].data.length/6), 1);

  // 30day Graph #############################################
  $.plot($('#graph-30day'), data_30day, {
    series: {
      points: {
        show: true,
        radius: 5 * scale,
        lineWidth: 2 * scale
      },
      lines: {
        show: true,
        lineWidth: 2 * scale
      },
      shadowSize: 0
    },
    grid: {
      color: '#646464',
      borderColor: 'transparent',
      borderWidth: 20 * scale,
      hoverable: true
    },
    yaxis: {
      tickDecimals: 0,
      ticks: scale < 1 ? yticks : null
    },
    xaxis: {
      mode: "time",
      ticks: scale < 1 ? xticks : null,
      minTickSize: [1, "day"],
      timeformat: "%m/%d"
    },
  });

  // alltime Graph ##############################################
  $.plot($('#graph-alltime'), data_alltime, {
    series: {
      points: {
        show: true,
        radius: radius_alltime * scale,
        lineWidth: 2 * scale
      },
      lines: {
        show: true,
        lineWidth: 2 * scale
      },
      shadowSize: 0
    },
    grid: {
      color: '#646464',
      borderColor: 'transparent',
      borderWidth: 20 * scale,
      hoverable: true
    },
    yaxis: {
      tickDecimals: 0,
      ticks: scale < 1 ? yticks : null
    },
    xaxis: {
      mode: "time",
      ticks: scale < 1 ? xticks : null,
      minTickSize: [min_tick_size, "day"],
      timeformat: "%m/%d/%Y"
    },
  });


  // Graph Toggle ############################################
  $('#graph-alltime').hide();

  $('#btn-30day').on('click', function (e) {
    $('#btn-alltime').removeClass('active');
    $('#graph-alltime').fadeOut();
    $(this).addClass('active');
    $('#graph-30day').fadeIn();
    e.preventDefault();
  });

  $('#btn-alltime').on('click', function (e) {
    $('#btn-30day').removeClass('active');
    $('#graph-30day').fadeOut();
    $(this).addClass('active');
    $('#graph-alltime').fadeIn().removeClass('hidden');
    e.preventDefault();
  });

  // Tooltip #################################################
  function showTooltip(x, y, contents) {
    var tip = $('<div id="tooltip">' + contents + '</div>').css({
      top: y - 16,
      left: x + 20
    }).appendTo('body');
    // If it would run off the right edge, show it on the left of the point instead.
    if (x + 20 + tip.outerWidth() > $(window).scrollLeft() + $(window).width()) {
      tip.css('left', Math.max(0, x - 20 - tip.outerWidth()));
    }
    tip.fadeIn();
  }

  var previousPoint = null;

  $('#graph-30day, #graph-alltime').bind('plothover', function (event, pos, item) {
    if (item) {
      if (previousPoint != item.dataIndex) {
        previousPoint = item.dataIndex;
        $('#tooltip').remove();
        var x = new Date(item.datapoint[0]),
        y = item.datapoint[1];
        showTooltip(item.pageX, item.pageY, y + '次访问于 ' + (x.getUTCMonth()+1) + '/' + x.getUTCDate());
      }
    } else {
      $('#tooltip').remove();
      previousPoint = null;
    }
  });

  $.plot('#piechart', city_data, {
    series: {
      pie: {
        show: true,
        innerRadius: 0.5,
        label: {
          threshold: 0.03
        },
        combine: {
          color: '#d66b84',
          threshold: 0.01
        }
      }
    },
    legend: {
      show: false
    },
    grid: {
      hoverable: true,
    }
  });

  var previousIndex = null;
  $('#piechart').bind('plothover', function (event, pos, item) {
    if (item) {
      if (previousIndex != item.seriesIndex) {
        previousIndex = item.seriesIndex;
        $('#tooltip').remove();
        showTooltip(pos.pageX, pos.pageY, item.datapoint[0].toFixed(0) +'%来自' + item.series.label + '的访问');
      }
    } else {
      $('#tooltip').remove();
      previousIndex = null;
    }
  });

});
