export function createTaskYield() {
  if (typeof MessageChannel !== "function") {
    return {
      next:()=>new Promise(resolve=>setTimeout(resolve,0)),
      close(){}
    };
  }

  const channel = new MessageChannel();
  let pending = null;
  let closed = false;

  channel.port1.onmessage = () => {
    const resolve = pending;
    pending = null;
    resolve?.();
  };

  return {
    next() {
      if (closed) return Promise.reject(new Error("Scheduler closed"));

      if (pending) {
        return Promise.reject(new Error("Concurrent polling"));
      }

      return new Promise(resolve => {
        pending = resolve;
        channel.port2.postMessage(0);
      });
    },

    close() {
      closed = true;
      const resolve = pending;
      pending = null;
      channel.port1.close();
      channel.port2.close();
      resolve?.();
    }
  };
}
