import { TURNSTILE_SCRIPT } from '@app/core';

// The bot check on the email form, on a phone: the widget in a web view
// (packages/core/src/turnstile.ts has the keys, shared with the site).

/** Where the phone apps' check says it is, so the widget's hostname matches. */
export const TURNSTILE_HOME = 'https://jonz.app/';

/**
 * The page a phone's web view loads: the widget, shown only if Cloudflare
 * needs a tap ("interaction-only"), posting each message to the app as JSON:
 * `{ token }` (null when it lapses or fails) and `{ show }` while it wants a tap.
 */
export function turnstilePage(siteKey: string, theme: 'light' | 'dark'): string {
  const options = JSON.stringify({ sitekey: siteKey, theme, appearance: 'interaction-only' });
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{margin:0;background:transparent}</style>
<script src="${TURNSTILE_SCRIPT}"></script></head><body><div id="check"></div><script>
function send(m){window.ReactNativeWebView.postMessage(JSON.stringify(m))}
function start(){
  var o=${options};
  o.callback=function(t){send({token:t})};
  o['expired-callback']=function(){send({token:null})};
  o['error-callback']=function(){send({token:null})};
  o['before-interactive-callback']=function(){send({show:true})};
  o['after-interactive-callback']=function(){send({show:false})};
  window.check=turnstile.render('#check',o);
}
window.resetCheck=function(){send({token:null});turnstile.reset(window.check)};
(function wait(){window.turnstile?start():setTimeout(wait,50)})();
</script></body></html>`;
}
