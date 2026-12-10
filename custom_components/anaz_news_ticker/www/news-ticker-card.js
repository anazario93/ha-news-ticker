const CARD_VERSION = "1.0.0";

class HANewsTickerEditor extends HTMLElement {
  setConfig(config) {
    this._config = { feeds: [], interval: 30, limit: 20, shuffle: false, show_navigation: true, ...config };
    this.render();
  }
  connectedCallback() { if (this._config) this.render(); }
  render() {
    if (!this.isConnected || !this._config) return;
    this.innerHTML = `
      <style>
        :host{display:block} label{display:block;font-size:13px;color:var(--primary-text-color);margin:12px 0 5px}
        textarea,input{box-sizing:border-box;width:100%;padding:10px;border:1px solid var(--divider-color);border-radius:6px;background:var(--card-background-color);color:var(--primary-text-color);font:inherit}
        .row{display:flex;gap:12px}.row>div{flex:1;min-width:0}.hint{font-size:12px;color:var(--secondary-text-color);margin-top:4px}
        ha-switch{display:block;margin-top:16px}
      </style>
      <label>RSS feed URLs</label>
      <textarea id="feeds" rows="5" placeholder="https://example.com/rss.xml&#10;BBC World|https://feeds.bbci.co.uk/news/world/rss.xml"></textarea>
      <div class="hint">One URL per line. Optionally use Source name|URL to customize the source label.</div>
      <div class="row">
        <div><label>Story rotation (seconds)</label><input id="interval" type="number" min="5" max="3600"></div>
        <div><label>Maximum stories</label><input id="limit" type="number" min="1" max="100"></div>
      </div>
      <div class="row">
        <div><label>Headline size (px)</label><input id="headline_size" type="number" min="14" max="40"></div>
        <div><label>Snippet size (px)</label><input id="snippet_size" type="number" min="10" max="24"></div>
      </div>
      <label>Card height (grid rows)</label><input id="rows" type="number" min="1" max="12">
      <label>Card width (grid columns)</label><input id="columns" type="number" min="1" max="12">
      <label><input id="shuffle" type="checkbox" style="width:auto"> Shuffle stories</label>
      <label><input id="show_navigation" type="checkbox" style="width:auto"> Show previous/next navigation</label>
      <label><input id="show_progress" type="checkbox" style="width:auto"> Show story progress indicator</label>
    `;
    const c = this._config;
    this.querySelector("#feeds").value = (c.feeds || []).map(f => f.label ? `${f.label}|${f.url}` : f.url).join("\n");
    for (const key of ["interval","limit","headline_size","snippet_size"]) this.querySelector("#"+key).value = c[key] ?? ({interval:30,limit:20,headline_size:22,snippet_size:13}[key]);
    this.querySelector("#rows").value = c.grid_options?.rows ?? 2;
    this.querySelector("#columns").value = c.grid_options?.columns ?? "full";
    this.querySelector("#shuffle").checked = c.shuffle === true;
    this.querySelector("#show_navigation").checked = c.show_navigation !== false;
    this.querySelector("#show_progress").checked = c.show_progress !== false;
    this.querySelectorAll("input,textarea").forEach(el => el.addEventListener("change", () => this.changed()));
  }
  changed() {
    const feeds = this.querySelector("#feeds").value.split("\n").map(s=>s.trim()).filter(Boolean).map(line=>{
      const i=line.indexOf("|"); return i>0 ? {label:line.slice(0,i).trim(),url:line.slice(i+1).trim()} : {url:line};
    });
    const old = this._config;
    const columnsRaw = this.querySelector("#columns").value;
    const config = {
      ...old, feeds,
      interval: Math.max(5, Number(this.querySelector("#interval").value)||30),
      limit: Math.max(1, Math.min(100, Number(this.querySelector("#limit").value)||20)),
      headline_size: Number(this.querySelector("#headline_size").value)||22,
      snippet_size: Number(this.querySelector("#snippet_size").value)||13,
      shuffle: this.querySelector("#shuffle").checked,
      show_navigation: this.querySelector("#show_navigation").checked,
      show_progress: this.querySelector("#show_progress").checked,
      grid_options: {...(old.grid_options||{}), rows: Number(this.querySelector("#rows").value)||2, columns: columnsRaw==="full" ? "full" : Number(columnsRaw)||6}
    };
    this._config = config;
    this.dispatchEvent(new CustomEvent("config-changed",{detail:{config},bubbles:true,composed:true}));
  }
}
customElements.define("ha-news-ticker-editor", HANewsTickerEditor);

class HANewsTickerCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({mode:"open"});
    this._stories=[]; this._index=0; this._timer=null; this._refresh=null; this._hass=null;
  }
  setConfig(config) {
    if (!config.feeds?.length) throw new Error("Please add at least one RSS feed URL.");
    this._config={interval:30,limit:20,headline_size:22,snippet_size:13,shuffle:false,show_navigation:true,show_progress:true,...config};
    this.render();
    if (this._hass) this.loadFeeds();
    if (this.isConnected) this.startTimers();
  }
  set hass(hass) {
    this._hass=hass;
    if (this._config && !this._loaded) { this._loaded=true; this.loadFeeds(); }
  }
  connectedCallback() { if(this._config) this.startTimers(); }
  disconnectedCallback() { this.stopTimers(); }
  getCardSize() { return this._config?.grid_options?.rows || 2; }
  getGridOptions() {
    return {columns:this._config?.grid_options?.columns || 6, rows:this._config?.grid_options?.rows || 2, min_columns:2, min_rows:1};
  }
  async loadFeeds() {
    if (!this._hass || !this._config) return;
    try {
      const result=await this._hass.connection.sendMessagePromise({
        type:"anaz_news_ticker/fetch", feeds:this._config.feeds, limit:this._config.limit
      });
      this._stories=this._config.shuffle ? this.shuffleStories(result.stories||[]) : (result.stories||[]);
      this._errors=result.errors||[];
      this._index=Math.min(this._index,Math.max(0,this._stories.length-1));
      this.render();
    } catch(err) {
      this._errors=[err.message||"Unable to retrieve RSS feeds."];
      this.render();
    }
  }
  shuffleStories(stories) {
    const shuffled=[...stories];
    for(let i=shuffled.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
    }
    return shuffled;
  }
  startTimers() {
    this.stopTimers();
    if (!this.isConnected) return;
    this._timer=setInterval(()=>{if(this._stories.length){this._index=(this._index+1)%this._stories.length;this.render();}},Math.max(5,this._config.interval)*1000);
    this._refresh=setInterval(()=>this.loadFeeds(),Math.max(5,this._config.refresh_interval||300)*1000);
  }
  stopTimers() { clearInterval(this._timer); clearInterval(this._refresh); }
  navigate(step) { if(!this._stories.length)return; this._index=(this._index+step+this._stories.length)%this._stories.length; this.render(); }
  render() {
    if(!this._config)return;
    const s=this._stories[this._index];
    const esc=v=>String(v||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    const c=this._config;
    const dots=c.show_progress && this._stories.length>1 ? `<div class="progress"><span>STORY ${this._index+1} OF ${this._stories.length}</span><div class="dots">${this._stories.slice(0,40).map((_,i)=>`<i class="${i===this._index?"active":""}"></i>`).join("")}</div></div>` : "";
    this.shadowRoot.innerHTML=`
      <style>
        :host{display:block;height:100%;--news-accent:var(--news-ticker-accent,var(--primary-color))}
        ha-card{box-sizing:border-box;height:100%;min-height:120px;padding:16px 18px;display:flex;flex-direction:column;justify-content:space-between;overflow:hidden}
        .source{font-size:11px;letter-spacing:.08em;font-weight:600;color:var(--secondary-text-color);text-transform:uppercase;margin-bottom:9px}
        .headline{font-size:${Number(c.headline_size)||22}px;line-height:1.22;font-weight:650;color:var(--primary-text-color);margin:0 0 9px}
        .snippet{font-size:${Number(c.snippet_size)||13}px;line-height:1.45;color:var(--secondary-text-color);margin:0}
        .empty{font-size:14px;color:var(--secondary-text-color);padding:12px 0}
        .error{font-size:12px;color:var(--error-color);margin-top:8px}
        .progress{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-top:14px;padding-top:10px;border-top:1px solid var(--divider-color);font-size:10px;letter-spacing:.06em;color:var(--secondary-text-color)}
        .dots{display:flex;gap:4px;align-items:center}.dots i{display:block;width:5px;height:5px;border-radius:50%;background:var(--divider-color)}.dots i.active{background:var(--news-accent);width:14px;border-radius:5px}
        .bottom{display:flex;align-items:center;justify-content:space-between;gap:10px}
        .nav{display:flex;gap:6px}.nav button{border:0;border-radius:50%;width:28px;height:28px;background:var(--secondary-background-color);color:var(--primary-text-color);font-size:17px;cursor:pointer}
        a{color:inherit;text-decoration:none}a:hover .headline{text-decoration:underline;text-decoration-color:var(--news-accent)}
      </style>
      <ha-card>
        <div class="story">
          ${s ? `<div class="source">${esc(s.source)}</div><a href="${esc(s.link)}" target="_blank" rel="noopener noreferrer"><h2 class="headline">${esc(s.title)}</h2></a><p class="snippet">${esc(s.snippet)}</p>` : `<div class="empty">${this._errors?.length ? "Unable to load news feeds." : "Loading news stories…"}</div>`}
          ${this._errors?.length ? `<div class="error">${esc(this._errors.join(" · "))}</div>` : ""}
        </div>
        <div class="bottom">${dots}${c.show_navigation && this._stories.length>1 ? '<div class="nav"><button id="prev" aria-label="Previous story">‹</button><button id="next" aria-label="Next story">›</button></div>' : ""}</div>
      </ha-card>`;
    this.shadowRoot.querySelector("#prev")?.addEventListener("click",()=>this.navigate(-1));
    this.shadowRoot.querySelector("#next")?.addEventListener("click",()=>this.navigate(1));
  }
  static getConfigElement() { return document.createElement("ha-news-ticker-editor"); }
  static getStubConfig() { return {feeds:[{url:"https://feeds.bbci.co.uk/news/world/rss.xml"}],interval:30,limit:20}; }
}
customElements.define("ha-news-ticker-card",HANewsTickerCard);

window.customCards=window.customCards||[];
window.customCards.push({type:"ha-news-ticker-card",name:"HA News Ticker",description:"Rotating headlines from one or more RSS/Atom feeds.",preview:true});
console.info(`%c HA NEWS TICKER %c v${CARD_VERSION} `, "color:white;background:#1677a8;font-weight:bold", "color:#1677a8;background:white;font-weight:bold");
