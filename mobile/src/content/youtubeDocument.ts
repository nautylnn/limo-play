// Official IFrame API only. No extracted stream URLs, custom transport controls,
// hidden branding, or ad blocking. Local WebView HTML uses the installed app ID
// as its HTTPS base URL, as required by YouTube's client-identity documentation.
export function youtubeDocument(videoId: string, appId: string, startSeconds = 0): { html: string; baseUrl: string } {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) throw new Error('Invalid YouTube video ID');
  if (!/^[a-z0-9][a-z0-9.-]{2,150}$/.test(appId)) throw new Error('Invalid app identity');
  const baseUrl = `https://${appId}/`;
  const start = Number.isFinite(startSeconds) ? Math.max(0, Math.floor(startSeconds)) : 0;
  const origin = baseUrl.slice(0, -1);
  return { baseUrl, html: `<!doctype html>
<html><head><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<style>html,body{margin:0;height:100%;background:#000}#player{width:100%;height:100%;min-height:200px}</style>
</head><body><div id="player"></div><script>
function send(type,value){if(window.ReactNativeWebView)window.ReactNativeWebView.postMessage(JSON.stringify({type:type,value:value}));}
window.onYouTubeIframeAPIReady=function(){new YT.Player('player',{
  width:'100%',height:'100%',videoId:${JSON.stringify(videoId)},
  playerVars:{playsinline:1,autoplay:0,start:${start},controls:1,fs:1,origin:${JSON.stringify(origin)}},
  events:{onReady:function(e){
    send('ready',true);
    setInterval(function(){if(e.target.getPlayerState()===1)send('position',e.target.getCurrentTime());},1000);
  },onError:function(e){send('error',e.data)},
  onStateChange:function(e){
    if(e.data===2)send('position',e.target.getCurrentTime());
    if(e.data===0)send('position',0);
    send('state',e.data);
  }}
});};
var script=document.createElement('script');script.src='https://www.youtube.com/iframe_api';
script.onerror=function(){send('network-error',true)};document.head.appendChild(script);
</script></body></html>` };
}

export function youtubeError(code: number): string {
  switch (code) {
    case 2: return 'YouTube rejected this video ID.';
    case 5: return 'This device could not play the embedded video. Open it in YouTube.';
    case 100: return 'Video is unavailable, private or removed.';
    case 101: case 150: return 'The owner disabled embedded playback. Open it in YouTube.';
    case 153: return 'YouTube could not verify the app identity. Try the standalone APK or open YouTube.';
    default: return `YouTube player error (${code}). Try opening the official YouTube app.`;
  }
}
