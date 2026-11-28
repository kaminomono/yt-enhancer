// 與 MAIN world player-bridge.js 溝通
YTE.bridge = {
  call(cmd, args) {
    return new Promise((resolve) => {
      const id = Math.random().toString(36).slice(2);
      const handler = (e) => {
        let d;
        try { d = JSON.parse(e.detail); } catch (err) { return; }
        if (d.id !== id) return;
        clearTimeout(timer);
        document.removeEventListener('yte:res', handler);
        resolve(d.result);
      };
      const timer = setTimeout(() => {
        document.removeEventListener('yte:res', handler);
        resolve(null);
      }, 2000);
      document.addEventListener('yte:res', handler);
      document.dispatchEvent(new CustomEvent('yte:req', { detail: JSON.stringify({ id, cmd, args: args || null }) }));
    });
  }
};
