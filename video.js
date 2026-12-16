/* 在瀏覽器內把目前的卡片文字錄成影片（canvas + MediaRecorder），不需要伺服器。
   XmasVideo.supported()  是否支援
   XmasVideo.make({title, body, sign, img, music, onProgress}) -> Promise<Blob>
   畫面規格與 make_video.py 相同（旋轉進場、停留、翻面），解析度 720x1280。 */
(function () {
  const W = 720, H = 1280, CW = 600, CH = 900, FPS = 30;
  const DURATION = 14;                       // 影片秒數（也是錄製所需時間）
  const FLY = 2.8, HOLD = 4.8, FLIP = 1.4;   // 進場結束、翻面開始、翻面耗時
  const DIST = 1733;                         // 透視距離
  const RED = '#b8322a', BROWN = '#5a3a2a';
  const SANS = '"PingFang TC","Noto Sans TC","Microsoft JhengHei","Noto Sans CJK TC",sans-serif';
  const HAND = '"Marker Felt","Comic Sans MS",' + SANS;

  const mk = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const easeOut = p => 1 - (1 - p) ** 3, easeIO = p => p * p * (3 - 2 * p);

  function roundRect(x, px, py, w, h, r) {
    x.beginPath(); x.moveTo(px + r, py);
    x.arcTo(px + w, py, px + w, py + h, r); x.arcTo(px + w, py + h, px, py + h, r);
    x.arcTo(px, py + h, px, py, r); x.arcTo(px, py, px + w, py, r); x.closePath();
  }

  // 自動換行：英文以單字為單位，中文逐字；標點不放在行首
  const NO_LEAD = /^[、。，．！？：；）」』”’…,.!?:;]/;
  function wrap(x, text, maxW) {
    const out = [];
    for (const para of text.split('\n')) {
      let line = '';
      for (const tok of para.match(/[\x21-\x7e]+\s*|\s+|[\s\S]/gu) || []) {
        if (line && x.measureText(line + tok).width > maxW && !NO_LEAD.test(tok)) {
          out.push(line.trimEnd()); line = tok.trimStart();
        } else line += tok;
      }
      out.push(line.trimEnd());
    }
    return out;
  }

  function makeFront(img) {
    const c = mk(CW, CH), x = c.getContext('2d');
    roundRect(x, 0, 0, CW, CH, 107); x.clip();
    const s = Math.max(CW / img.naturalWidth, CH / img.naturalHeight);
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    x.drawImage(img, (CW - w) / 2, (CH - h) / 2, w, h);
    return c;
  }

  function makeBack(title, body, sign) {
    const c = mk(CW, CH), x = c.getContext('2d');
    roundRect(x, 0, 0, CW, CH, 107); x.clip();
    x.fillStyle = '#fff6d6'; x.fillRect(0, 0, CW, CH);
    x.strokeStyle = RED; x.lineWidth = 3; x.setLineDash([14, 9]);
    roundRect(x, 40, 40, CW - 80, CH - 80, 16); x.stroke(); x.setLineDash([]);
    const LEFT = 80, MW = CW - 2 * LEFT;
    x.textBaseline = 'middle';

    // 標題：最多兩行，太長就縮小
    let ts = 56, tl;
    for (; ts >= 32; ts -= 4) { x.font = `700 ${ts}px ${HAND}`; tl = wrap(x, title, MW); if (tl.length <= 2) break; }
    x.fillStyle = RED; x.textAlign = 'center';
    tl.forEach((t, i) => x.fillText(t, CW / 2, 195 + (i - (tl.length - 1) / 2) * ts * 1.25, MW + 40));

    // 內容：放不下就縮小字級
    const TOP = 300, ZONE = 400;
    let bs = 32, bl, lh;
    for (; bs >= 20; bs -= 2) { x.font = `${bs}px ${SANS}`; lh = bs * 1.95; bl = wrap(x, body, MW); if (bl.length * lh <= ZONE) break; }
    x.fillStyle = BROWN; x.textAlign = 'left';
    const y0 = TOP + (ZONE - bl.length * lh) / 2 + lh / 2;
    bl.forEach((t, i) => x.fillText(t, LEFT, y0 + i * lh));

    // 署名：靠右，最多兩行
    let ss = 32, sl;
    for (; ss >= 20; ss -= 2) { x.font = `700 ${ss}px ${SANS}`; sl = wrap(x, sign, MW); if (sl.length <= 2) break; }
    x.fillStyle = '#2f6b4f'; x.textAlign = 'right';
    sl.forEach((t, i) => x.fillText(t, CW - LEFT + 10, 770 - (sl.length - 1 - i) * ss * 1.4));
    return c;
  }

  function makeBg() {
    const c = mk(W, H), x = c.getContext('2d');
    const g = x.createRadialGradient(W / 2, H * .4, 0, W / 2, H * .4, H * .6);
    g.addColorStop(0, '#2f6b4f'); g.addColorStop(1, '#123326');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    return c;
  }

  function makeFlakes() {
    let s = 7;
    const rnd = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return Array.from({ length: 90 }, () => ({ x: rnd() * W, y: rnd() * H, r: 2 + rnd() * 4,
      v: 60 + rnd() * 90, a: (70 + rnd() * 140) / 255, p: rnd() * 6 }));
  }

  function pose(t) {                         // [旋轉角度, 縮放]
    if (t < FLY) { const p = easeOut(t / FLY); return [-1080 * (1 - p), .15 + .85 * p]; }
    if (t < HOLD) return [0, 1];
    return [180 * easeIO(Math.min((t - HOLD) / FLIP, 1)), 1];
  }

  function draw(ctx, S, t) {
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(S.bg, 0, 0);
    ctx.fillStyle = '#fff';
    for (const f of S.flakes) {
      ctx.globalAlpha = f.a; ctx.beginPath();
      ctx.arc(f.x + 17 * Math.sin(t + f.p), (f.y + f.v * t) % (H + 20) - 10, f.r, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;

    const [deg, scale] = pose(t);
    let a = deg * Math.PI / 180, face = S.front;
    if (Math.cos(a) < 0) { face = S.back; a -= Math.PI; }
    const cosA = Math.cos(a), sinA = Math.sin(a);
    if (Math.abs(cosA) < .02) return;

    const quad = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => {
      const x = u * CW / 2 * scale, k = DIST / (DIST + x * sinA);
      return [W / 2 + x * cosA * k, H / 2 + v * CH / 2 * scale * k];
    });
    const OFF = 5000;                         // 只畫陰影：本體移到畫面外，陰影偏移回來
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 24; ctx.shadowOffsetX = OFF; ctx.shadowOffsetY = 23;
    ctx.fillStyle = '#000'; ctx.beginPath();
    quad.forEach(([x, y], i) => i ? ctx.lineTo(x - OFF, y) : ctx.moveTo(x - OFF, y));
    ctx.closePath(); ctx.fill(); ctx.restore();

    const STEP = 2;                           // 逐條直切片貼圖，做出透視
    for (let sx = 0; sx < CW; sx += STEP) {
      const x0 = (sx - CW / 2) * scale, x1 = (sx + STEP - CW / 2) * scale;
      const k0 = DIST / (DIST + x0 * sinA), k1 = DIST / (DIST + x1 * sinA);
      const X0 = W / 2 + x0 * cosA * k0, X1 = W / 2 + x1 * cosA * k1, h = CH * scale * k0;
      ctx.drawImage(face, sx, 0, STEP, CH, Math.min(X0, X1), H / 2 - h / 2, Math.abs(X1 - X0) + .8, h);
    }
  }

  const TYPES = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus',
                 'video/webm;codecs=vp8,opus', 'video/webm'];
  const pickType = () => typeof MediaRecorder === 'undefined' ? '' : TYPES.find(t => MediaRecorder.isTypeSupported(t)) || '';

  window.XmasVideo = {
    DURATION,
    supported: () => !!pickType() && !!mk(1, 1).captureStream,
    draw,
    scene: ({ title, body, sign, img }) =>
      ({ bg: makeBg(), flakes: makeFlakes(), front: makeFront(img), back: makeBack(title, body, sign) }),
    async make({ title, body, sign, img, music, onProgress }) {
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const S = window.XmasVideo.scene({ title, body, sign, img });
      const cv = mk(W, H), ctx = cv.getContext('2d');
      draw(ctx, S, 0);
      const stream = cv.captureStream(FPS);

      let ac = null, src = null, gain = null;
      if (music) {                            // 音樂拿不到就做無聲影片
        try {
          ac = new (window.AudioContext || window.webkitAudioContext)();
          const buf = await ac.decodeAudioData(await (await fetch(music)).arrayBuffer());
          const dst = ac.createMediaStreamDestination();
          src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
          gain = ac.createGain(); src.connect(gain); gain.connect(dst);
          stream.addTrack(dst.stream.getAudioTracks()[0]);
        } catch (e) { console.warn('音樂載入失敗，改錄無聲影片', e); ac = src = null; }
      }

      const mime = pickType(), chunks = [];
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4e6, audioBitsPerSecond: 128e3 });
      rec.ondataavailable = e => e.data && e.data.size && chunks.push(e.data);
      return new Promise((resolve, reject) => {
        rec.onerror = e => reject(e.error || e);
        rec.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] }));
        rec.start();
        if (src) {
          const now = ac.currentTime;
          gain.gain.setValueAtTime(1, now + DURATION - 1.5);
          gain.gain.linearRampToValueAtTime(0, now + DURATION);
          src.start();
        }
        const t0 = performance.now();
        (function tick() {
          const t = (performance.now() - t0) / 1000;
          draw(ctx, S, Math.min(t, DURATION));
          if (onProgress) onProgress(Math.min(t / DURATION, 1));
          if (t < DURATION) return requestAnimationFrame(tick);
          rec.stop(); if (src) src.stop(); if (ac) ac.close();
        })();
      });
    },
  };
})();
