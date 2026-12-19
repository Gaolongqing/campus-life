/* ============================================================
   荔园圈 · 图片压缩
   ============================================================ */

/* ---------------- 图片压缩（上传管线共用） ---------------- */
  /**
   * 将 File 压缩为 JPEG dataURL
   * @param {File} file
   * @param {{maxSide?: number, quality?: number}} [opts]
   * @returns {Promise<{src: string, width: number, height: number}>}
   */
  function compressImage(file, opts) {
    opts = opts || {};
    var maxSide = opts.maxSide || 1080;
    var quality = opts.quality || 0.78;
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf('image/') !== 0) {
        reject(new Error('请选择图片文件'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取图片失败，请重试')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解析失败，请更换一张图片')); };
        img.onload = function () {
          var scale = Math.min(1, maxSide / Math.max(img.width, img.height));
          var w = Math.max(1, Math.round(img.width * scale));
          var h = Math.max(1, Math.round(img.height * scale));
          try {
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve({ src: canvas.toDataURL('image/jpeg', quality), width: w, height: h });
          } catch {
            reject(new Error('图片压缩失败，请重试'));
          }
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

export { compressImage };
