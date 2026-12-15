// حارس الشبكة: بيسجّل أي محاولة اتصال من الصفحة لعنوان بره الموقع.
// ده مش الحماية نفسها، الحماية هي الـ CSP في index.html اللي بيمنع الاتصال أصلاً،
// والحارس هنا عشان تشوف الرقم بنفسك في الواجهة.
const report = { external: [], sameOrigin: 0 };

function classify(url) {
  try {
    const target = new URL(url, location.href);
    if (target.origin === location.origin) {
      report.sameOrigin += 1;
      return true;
    }
    report.external.push(target.href);
    return false;
  } catch {
    report.external.push(String(url));
    return false;
  }
}

export function installNetworkGuard() {
  if (window.__nassGuard) return report;
  window.__nassGuard = report;

  const originalFetch = window.fetch;
  window.fetch = function guardedFetch(input, init) {
    classify(typeof input === 'string' ? input : input && input.url);
    return originalFetch.call(this, input, init);
  };

  const open = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function guardedOpen(method, url, ...rest) {
    classify(url);
    return open.call(this, method, url, ...rest);
  };

  if (navigator.sendBeacon) {
    const beacon = navigator.sendBeacon.bind(navigator);
    navigator.sendBeacon = (url, data) => {
      classify(url);
      return beacon(url, data);
    };
  }

  const NativeWebSocket = window.WebSocket;
  if (NativeWebSocket) {
    window.WebSocket = function guardedSocket(url, protocols) {
      classify(url);
      return new NativeWebSocket(url, protocols);
    };
    window.WebSocket.prototype = NativeWebSocket.prototype;
  }

  return report;
}

export function networkReport() {
  return { external: [...report.external], sameOrigin: report.sameOrigin };
}
