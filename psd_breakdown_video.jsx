#target photoshop
/*
  PSD Breakdown Video (one-click) - Photoshop ExtendScript, Windows
  ------------------------------------------------------------------
  1. Works on a DUPLICATE of your open PSD (the original is never touched).
  2. Reveals layers/groups one by one (bottom -> top), rendering each step as a PNG.
  3. Runs FFmpeg silently in the background and builds the MP4 (1080p / 2K / 4K).
  4. Saves the video next to your PSD, then deletes all temporary files.

  Requirement: FFmpeg installed once (ffmpeg.exe). If the script cannot find it,
  it asks you to pick ffmpeg.exe one time and remembers it.

  Run: File > Scripts > Browse... > pick this file (with your PSD open).
*/
(function () {
  if (app.documents.length === 0) { alert("Open your PSD file first."); return; }
  if ($.os.indexOf("Windows") < 0) {
    alert("The fully automatic video export currently supports Windows only.");
    return;
  }
  var src = app.activeDocument;
  var PRESETS = [
    ["YouTube / wide 16:9 - Full HD 1920x1080", 1920, 1080],
    ["YouTube / wide 16:9 - 2K 2560x1440", 2560, 1440],
    ["YouTube / wide 16:9 - 4K 3840x2160", 3840, 2160],
    ["Instagram / Facebook post 4:5 - 1080x1350", 1080, 1350],
    ["Square 1:1 - 1080x1080", 1080, 1080],
    ["Reels / Shorts / TikTok / Story 9:16 - 1080x1920", 1080, 1920]
  ];

  // ---------- DIALOG ----------
  var w = new Window("dialog", "PSD Breakdown Video");
  w.orientation = "column";
  w.alignChildren = "fill";

  var p1 = w.add("panel", undefined, "Steps");
  p1.alignChildren = "left";
  var modeDD = p1.add("dropdownlist", undefined, [
    "Top-level layers & groups (recommended)",
    "Every individual layer (inside groups too)"
  ]);
  modeDD.selection = 0;

  var p2 = w.add("panel", undefined, "Video");
  p2.alignChildren = "left";
  function row(label, ctrlFn) {
    var g = p2.add("group");
    g.add("statictext", undefined, label).preferredSize.width = 200;
    return ctrlFn(g);
  }
  var frameDD = row("Frame size / ratio", function (g) {
    var labels = [];
    for (var q = 0; q < PRESETS.length; q++) labels.push(PRESETS[q][0]);
    labels.push("Custom - pixels (width x height)");
    labels.push("Custom - ratio (e.g. 3:2)");
    var d = g.add("dropdownlist", undefined, labels);
    d.selection = 1; return d;
  });
  var cpxG = p2.add("group");
  cpxG.add("statictext", undefined, "   Custom pixels: width x height").preferredSize.width = 200;
  var cwEt = cpxG.add("edittext", undefined, "1920"); cwEt.preferredSize.width = 55;
  cpxG.add("statictext", undefined, "x");
  var chEt = cpxG.add("edittext", undefined, "1080"); chEt.preferredSize.width = 55;
  var crtG = p2.add("group");
  crtG.add("statictext", undefined, "   Custom ratio W : H, longest side px").preferredSize.width = 200;
  var rwEt = crtG.add("edittext", undefined, "3"); rwEt.preferredSize.width = 35;
  crtG.add("statictext", undefined, ":");
  var rhEt = crtG.add("edittext", undefined, "2"); rhEt.preferredSize.width = 35;
  var rlEt = crtG.add("edittext", undefined, "1920"); rlEt.preferredSize.width = 55;
  function updateFrameUI() {
    var fi = frameDD.selection.index;
    cpxG.enabled = (fi === PRESETS.length);
    crtG.enabled = (fi === PRESETS.length + 1);
  }
  frameDD.onChange = updateFrameUI;
  updateFrameUI();
  var fitDD = row("Fit mode", function (g) {
    var d = g.add("dropdownlist", undefined, ["Fit inside (keep everything, add bars)", "Fill frame (crop the edges)"]);
    d.selection = 0; return d;
  });
  var fpsDD = row("Frame rate (fps)", function (g) {
    var d = g.add("dropdownlist", undefined, ["30", "60"]);
    d.selection = 0; return d;
  });
  var totalEt = row("Total video length (sec, 0 = auto)", function (g) {
    var e = g.add("edittext", undefined, "30"); e.preferredSize.width = 60; return e;
  });
  var holdEt = row("Seconds per step (used if length = 0)", function (g) {
    var e = g.add("edittext", undefined, "1.2"); e.preferredSize.width = 60; return e;
  });
  var fadeEt = row("Crossfade (sec, 0 = hard cut)", function (g) {
    var e = g.add("edittext", undefined, "0.4"); e.preferredSize.width = 60; return e;
  });
  var finalEt = row("Final result hold (sec)", function (g) {
    var e = g.add("edittext", undefined, "3"); e.preferredSize.width = 60; return e;
  });
  var bgEt = row("Background color (hex)", function (g) {
    var e = g.add("edittext", undefined, "111111"); e.preferredSize.width = 60; return e;
  });
  var backdropCk = p2.add("checkbox", undefined, "Add solid backdrop behind transparent PSDs");
  backdropCk.value = true;

  var bg = w.add("group");
  bg.alignment = "right";
  bg.add("button", undefined, "Cancel", { name: "cancel" });
  bg.add("button", undefined, "Create video", { name: "ok" });

  if (w.show() !== 1) return;

  function num(et, def) { var v = parseFloat(et.text); return (isNaN(v) || v < 0) ? def : v; }
  var total = num(totalEt, 0);
  var hold = num(holdEt, 1.2); if (hold <= 0) hold = 1.2;
  var fade = num(fadeEt, 0.4);
  var finalHold = num(finalEt, 3);
  var hex = bgEt.text.replace(/[^0-9a-fA-F]/g, "");
  if (hex.length !== 6) hex = "111111";
  var fi = frameDD.selection.index;
  var FW, FH;
  if (fi < PRESETS.length) {
    FW = PRESETS[fi][1]; FH = PRESETS[fi][2];
  } else if (fi === PRESETS.length) {
    FW = parseInt(cwEt.text, 10); FH = parseInt(chEt.text, 10);
  } else {
    var rw = parseFloat(rwEt.text), rh = parseFloat(rhEt.text), rl = parseInt(rlEt.text, 10);
    if (isNaN(rw) || isNaN(rh) || isNaN(rl) || rw <= 0 || rh <= 0) { FW = NaN; FH = NaN; }
    else if (rw >= rh) { FW = rl; FH = Math.round(rl * rh / rw); }
    else { FH = rl; FW = Math.round(rl * rw / rh); }
  }
  if (isNaN(FW) || isNaN(FH) || FW < 64 || FH < 64 || FW > 8192 || FH > 8192) {
    alert("Invalid frame size. Use values between 64 and 8192 pixels.");
    return;
  }
  FW -= FW % 2; FH -= FH % 2; // video encoders need even dimensions
  var res = [FW, FH, FW + "x" + FH];
  var fillMode = (fitDD.selection.index === 1);
  var fps = parseInt(fpsDD.selection.text, 10);
  var flatMode = (modeDD.selection.index === 1);

  // ---------- OUTPUT LOCATION ----------
  var finalDir = null;
  try { finalDir = src.path; } catch (eP) { finalDir = null; }
  if (!finalDir) finalDir = Folder.selectDialog("Your PSD is not saved yet. Choose where to save the video");
  if (!finalDir) return;
  var base = src.name.replace(/\.[^\.]+$/, "").replace(/[\\\/:*?"<>|]/g, "_");
  var stamp = new Date().getTime();
  var finalFile = new File(finalDir.fsName + "/" + base + "_breakdown_" + res[2] + ".mp4");
  if (finalFile.exists) finalFile = new File(finalDir.fsName + "/" + base + "_breakdown_" + res[2] + "_" + stamp + ".mp4");

  var workDir = new Folder(Folder.temp.fsName + "/psd_breakdown_" + stamp);
  workDir.create();
  var workPath = workDir.fsName; // backslashes (Windows)

  // ---------- HELPERS ----------
  function isGroup(l) { return l.typename === "LayerSet"; }
  function p4(n) { var s = String(n); while (s.length < 4) s = "0" + s; return s; }
  function fname(i) { return "frame_" + p4(i + 1) + ".png"; }
  function isEmptyLayer(l) {
    try {
      if (l.kind === LayerKind.NORMAL) {
        var b = l.bounds;
        return (b[0].value === b[2].value) || (b[1].value === b[3].value);
      }
    } catch (e) { }
    return false;
  }
  function collectTop(doc) {
    var out = [];
    for (var i = doc.layers.length - 1; i >= 0; i--) {
      var l = doc.layers[i];
      if (l.visible && !isEmptyLayer(l)) out.push(l);
    }
    return out;
  }
  function collectFlat(container, out) {
    for (var i = container.layers.length - 1; i >= 0; i--) {
      var l = container.layers[i];
      if (!l.visible) continue;
      if (isGroup(l)) collectFlat(l, out);
      else if (!isEmptyLayer(l)) out.push(l);
    }
    return out;
  }
  function writeFile(path, text, lf) {
    var f = new File(path);
    f.encoding = "UTF-8";
    f.lineFeed = lf;
    f.open("w");
    f.write(text);
    f.close();
  }
  function readFile(path) {
    var f = new File(path);
    if (!f.exists) return "";
    f.encoding = "UTF-8";
    f.open("r");
    var s = f.read();
    f.close();
    return s;
  }
  function removeFolder(fd) {
    try {
      var items = fd.getFiles();
      for (var i = 0; i < items.length; i++) { if (items[i] instanceof File) items[i].remove(); }
      fd.remove();
    } catch (e) { }
  }

  var settings = new File(Folder.userData.fsName + "/psd_breakdown_ffmpeg.txt");
  function loadFF() {
    var s = readFile(settings.fsName).replace(/[\r\n]+/g, "");
    if (s && new File(s).exists) return s;
    return "ffmpeg";
  }
  function saveFF(p) { writeFile(settings.fsName, p, "Unix"); }

  // ---------- MAIN ----------
  var oldDialogs = app.displayDialogs;
  app.displayDialogs = DialogModes.NO;
  var work = null;
  var pw = null;
  var keepTemp = false;

  try {
    work = src.duplicate();
    app.activeDocument = work;
    if (work.mode !== DocumentMode.RGB) work.changeMode(ChangeMode.RGB);
    if (work.bitsPerChannel !== BitsPerChannelType.EIGHT) work.bitsPerChannel = BitsPerChannelType.EIGHT;

    var steps = flatMode ? collectFlat(work, []) : collectTop(work);
    var n = steps.length;
    if (n === 0) {
      alert("No visible layers found to animate.");
      work.close(SaveOptions.DONOTSAVECHANGES); work = null;
      app.activeDocument = src; app.displayDialogs = oldDialogs;
      removeFolder(workDir);
      return;
    }

    // ----- timing (total length overrides seconds-per-step) -----
    var useFade = (n > 1 && fade > 0 && n <= 130);
    if (!useFade) fade = 0;
    if (total > 0) {
      if (finalHold > total * 0.3) finalHold = total * 0.3;
      if (n === 1) {
        finalHold = total;
      } else {
        hold = (total - finalHold - fade) / (n - 1);
        if (useFade && fade > hold * 0.5) {
          fade = hold * 0.5;
          hold = (total - finalHold - fade) / (n - 1);
        }
        if (hold < 0.05) {
          alert("Too many steps (" + n + ") for a " + total + " sec video.\nIncrease the total length or use top-level layers mode.");
          work.close(SaveOptions.DONOTSAVECHANGES); work = null;
          app.activeDocument = src; app.displayDialogs = oldDialogs;
          removeFolder(workDir);
          return;
        }
      }
    } else if (useFade && fade >= hold) {
      fade = hold * 0.5;
    }

    var i;
    for (i = 0; i < n; i++) steps[i].visible = false;

    // solid backdrop (only if the PSD has no opaque Background layer)
    if (backdropCk.value) {
      try {
        var last = work.layers[work.layers.length - 1];
        var hasBgLayer = false;
        try { hasBgLayer = (!isGroup(last) && last.isBackgroundLayer); } catch (e1) { }
        if (!hasBgLayer) {
          var bgl = work.artLayers.add();
          bgl.name = "_backdrop";
          work.selection.selectAll();
          var col = new SolidColor();
          col.rgb.hexValue = hex;
          work.selection.fill(col);
          work.selection.deselect();
          bgl.move(work.layers[work.layers.length - 1], ElementPlacement.PLACEAFTER);
        }
      } catch (e2) { }
    }

    pw = new Window("palette", "Creating breakdown video...");
    pw.pb = pw.add("progressbar", undefined, 0, n);
    pw.pb.preferredSize.width = 340;
    pw.st = pw.add("statictext", undefined, "Starting...");
    pw.st.preferredSize.width = 340;
    pw.show();

    var png = new PNGSaveOptions();
    png.compression = 3;
    png.interlaced = false;

    for (i = 0; i < n; i++) {
      steps[i].visible = true;
      work.saveAs(new File(workPath + "/" + fname(i)), png, true, Extension.LOWERCASE);
      pw.pb.value = i + 1;
      pw.st.text = "Rendering step " + (i + 1) + " / " + n;
      pw.update();
    }

    work.close(SaveOptions.DONOTSAVECHANGES);
    work = null;
    app.activeDocument = src;

    // ----- build FFmpeg command -----
    var W = res[0], H = res[1];
    var fitPart = fillMode
      ? ("scale=" + W + ":" + H + ":force_original_aspect_ratio=increase:flags=lanczos,crop=" + W + ":" + H)
      : ("scale=" + W + ":" + H + ":force_original_aspect_ratio=decrease:flags=lanczos," +
        "pad=" + W + ":" + H + ":(ow-iw)/2:(oh-ih)/2:color=0x" + hex);
    var vfChain = fitPart + ",setsar=1,fps=" + fps + ",format=yuv420p";
    var enc = "-c:v libx264 -preset slow -crf 14 -profile:v high -pix_fmt yuv420p " +
      "-colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart";
    var cmd;
    var cmdAlt = "";

    if (useFade) {
      var inputs = "";
      var lines = [];
      for (i = 0; i < n; i++) {
        var d = (i < n - 1) ? (hold + fade) : (finalHold + fade);
        inputs += " -loop 1 -framerate " + fps + " -t " + d.toFixed(3) + " -i " + fname(i);
        lines.push("[" + i + ":v]" + vfChain + "[v" + i + "]");
      }
      var prev = "v0";
      for (i = 1; i < n; i++) {
        var outl = (i === n - 1) ? "vout" : ("x" + i);
        lines.push("[" + prev + "][v" + i + "]xfade=transition=fade:duration=" + fade.toFixed(3) +
          ":offset=" + (i * hold).toFixed(3) + "[" + outl + "]");
        prev = outl;
      }
      writeFile(workPath + "/filter.txt", lines.join(";\n"), "Unix");
      // FFmpeg 7+ / 8 use "-/filter_complex file"; older builds only know "-filter_complex_script file"
      cmd = "\"%FF%\" -y" + inputs + " -/filter_complex filter.txt -map \"[vout]\" " + enc + " out.mp4";
      cmdAlt = "\"%FF%\" -y" + inputs + " -filter_complex_script filter.txt -map \"[vout]\" " + enc + " out.mp4";
    } else {
      var list = "";
      for (i = 0; i < n; i++) {
        list += "file '" + fname(i) + "'\n";
        list += "duration " + ((i < n - 1) ? hold : finalHold).toFixed(3) + "\n";
      }
      list += "file '" + fname(n - 1) + "'\n";
      writeFile(workPath + "/list.txt", list, "Unix");
      cmd = "\"%FF%\" -y -f concat -safe 0 -i list.txt -vf \"" + vfChain + "\" " + enc + " out.mp4";
    }

    // ----- run FFmpeg silently and wait -----
    function runEncode(ff) {
      var done = new File(workPath + "/done.txt");
      if (done.exists) done.remove();
      var outf = new File(workPath + "/out.mp4");
      if (outf.exists) outf.remove();

      var bat = "@echo off\r\nchcp 65001 >nul\r\ncd /d \"" + workPath + "\"\r\n" +
        "set \"FF=" + ff + "\"\r\n" +
        cmd + " > ffmpeg.log 2>&1\r\n" +
        (cmdAlt ? ("if errorlevel 1 " + cmdAlt + " >> ffmpeg.log 2>&1\r\n") : "") +
        ">done.txt echo %errorlevel%\r\n";
      writeFile(workPath + "/run.bat", bat, "Windows");

      var vbs = "Set sh = CreateObject(\"WScript.Shell\")\r\n" +
        "sh.Run \"cmd /c \" & Chr(34) & Chr(34) & \"" + workPath + "\\run.bat\" & Chr(34) & Chr(34), 0, True\r\n";
      writeFile(workPath + "/run.vbs", vbs, "Windows");
      new File(workPath + "/run.vbs").execute();

      var t0 = new Date().getTime();
      while (!done.exists) {
        $.sleep(500);
        var secs = Math.round((new Date().getTime() - t0) / 1000);
        pw.st.text = "Encoding video... " + secs + " sec";
        pw.update();
        if (secs > 7200) return -1;
      }
      $.sleep(400);
      return parseInt(readFile(done.fsName).replace(/\s+/g, ""), 10);
    }

    pw.pb.value = n;
    pw.st.text = "Encoding video...";
    pw.update();

    var code = runEncode(loadFF());
    var outFile = new File(workPath + "/out.mp4");

    if (!outFile.exists) {
      var log = readFile(workPath + "/ffmpeg.log");
      var missing = /not recognized|cannot find the (path|file)|The system cannot/i.test(log);
      if (missing) {
        pw.hide();
        alert("FFmpeg was not found.\nPlease select ffmpeg.exe (one time only).");
        var picked = File.openDialog("Select ffmpeg.exe", "ffmpeg.exe:ffmpeg.exe,Executable:*.exe");
        if (picked) {
          saveFF(picked.fsName);
          pw.show();
          code = runEncode(picked.fsName);
          outFile = new File(workPath + "/out.mp4");
        }
      }
    }

    pw.close();
    pw = null;

    if (outFile.exists && (code === 0 || isNaN(code))) {
      if (outFile.copy(finalFile.fsName)) {
        removeFolder(workDir);
        try { finalDir.execute(); } catch (eX) { }
        alert("Video created!\n\n" + finalFile.fsName + "\n\n" + n + " steps, " + res[2] + " @ " + fps + " fps");
      } else {
        keepTemp = true;
        alert("Video was created but could not be copied.\nFind it here:\n" + workPath + "\\out.mp4");
      }
    } else {
      keepTemp = true;
      var tail = readFile(workPath + "/ffmpeg.log");
      if (tail.length > 700) tail = tail.substring(tail.length - 700);
      alert("Video creation failed.\n\nDetails (ffmpeg.log):\n" + tail + "\n\nTemp folder kept:\n" + workPath);
    }
  } catch (err) {
    keepTemp = true;
    try { if (pw) pw.close(); } catch (e3) { }
    try { if (work) work.close(SaveOptions.DONOTSAVECHANGES); } catch (e4) { }
    try { app.activeDocument = src; } catch (e5) { }
    alert("Error: " + err.message + (err.line ? " (line " + err.line + ")" : ""));
  }
  app.displayDialogs = oldDialogs;
})();
