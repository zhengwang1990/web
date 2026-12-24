$(document).ready(function () {

  // one entry per day, oldest first
  var data_30day = [{color: data_alltime[0].color, data: data_alltime[0].data.slice(-30)}];
  var radius_alltime = Math.max(Math.min(5, 5*30/data_alltime[0].data.length), 1);
  var min_tick_size = Math.max(Math.floor(data_alltime[0].data.length/6), 1);

  function drawGraph(graph, data, radius, minTickDays, timeformat) {
    // On phones the charts are drawn at the size they had when the page was laid out
    // 980px wide and scaled to the screen (see graph.css), so scale points and lines too.
    var scale = window.innerWidth < 576 ? window.innerWidth / 980 : 1;
    // flot picks the number of ticks from the drawing size; use the unscaled size.
    var xticks = 0.3 * Math.sqrt(graph.width() / scale);
    var yticks = 0.3 * Math.sqrt(graph.height() / scale);

    $.plot(graph, data, {
      series: {
        points: {
          show: true,
          radius: radius * scale,
          lineWidth: 2 * scale
        },
        lines: {
          show: true,
          lineWidth: 2 * scale,
          fill: 0.15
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
        min: 0,
        tickDecimals: 0,
        ticks: scale < 1 ? yticks : null
      },
      xaxis: {
        mode: "time",
        ticks: scale < 1 ? xticks : null,
        minTickSize: [minTickDays, "day"],
        timeformat: timeformat
      },
    });
  }

  function drawGraphs() {
    $('#tooltip').remove();
    // flot can't measure labels in a hidden element, so show both while drawing
    var hidden = $('#graph-30day, #graph-alltime').filter(':hidden').show();
    drawGraph($('#graph-30day'), data_30day, 5, 1, "%m/%d");
    drawGraph($('#graph-alltime'), data_alltime, radius_alltime, min_tick_size, "%m/%d/%Y");
    hidden.hide();
  }
  drawGraphs();

  // Redraw at the new size when the window is resized or the phone is rotated.
  // Phones also fire resize when the address bar hides, so only react to the width.
  var drawnWidth = window.innerWidth;
  var resizeTimer = null;
  $(window).on('resize', function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(function () {
      if (window.innerWidth === drawnWidth) return;
      drawnWidth = window.innerWidth;
      drawGraphs();
    }, 100);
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

  // Visit source toggle
  $('#btn-source-10day, #btn-source-30day').on('click', function () {
    var is10 = this.id === 'btn-source-10day';
    $('#btn-source-10day').toggleClass('active', is10);
    $('#btn-source-30day').toggleClass('active', !is10);
    $('#source-10day').toggle(is10);
    $('#source-30day').toggle(!is10);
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

});
