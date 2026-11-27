const $=id=>document.getElementById(id), fmt=n=>Number(n).toLocaleString("fa-IR",{maximumFractionDigits:4}), all=[], favs=new Set(JSON.parse(localStorage.getItem("narkhad_favs")||"[]"));
let items=[],meta={},active="overview";
const pages={overview:"نمای کلی",currency:"ارزها",gold:"طلا و سکه",crypto:"رمزارزها",global:"بازار جهانی",analysis:"نمودار و تحلیل",tools:"ابزارها",news:"مجله اقتصادی",favorites:"علاقه‌مندی‌ها",admin:"پنل مدیریت"};
function toast(s){const t=$("toast");t.textContent=s;t.classList.add("show");setTimeout(()=>t.classList.remove("show"),2600)}
function money(x){return (["IRT","IRT_TOMAN","TOMAN"].includes((x.currency||"").toUpperCase()))?"تومان":x.currency||""}
function symbol(s){return items.find(x=>x.symbol===s)}
function pct(x){let n=Number(x.change_pct??x.change??0);return (n>0?"+":"")+fmt(n)+"٪"}
function cat(x){let c=(x.category||"").toLowerCase(),s=(x.symbol||"").toUpperCase();if(c.includes("currency")||c.includes("forex")||c.includes("fx"))return "currency";if(c.includes("gold")||c.includes("coin")||s.startsWith("GOLD_")||s.startsWith("COIN_"))return "gold";if(c.includes("crypto"))return "crypto";return "global"}
function priceText(x){return x?fmt(x.price)+" "+money(x):"—"}
function timestamp(x){return x.timestamp_jalali||x.timestamp_tehran||x.timestamp||"—"}
function renderRows(id,list){
 const tb=$(id);if(!tb)return;
 tb.innerHTML=list.map(x=>`<tr><td><span class="asset-name">${x.name_fa||x.name_en||x.symbol}</span><span class="asset-symbol">${x.symbol}</span></td><td class="num">${priceText(x)}</td><td class="${Number(x.change_pct??x.change)>=0?"up":"down"}">${pct(x)}</td><td>${x.low!=null?fmt(x.low):"—"} / ${x.high!=null?fmt(x.high):"—"}</td><td>${timestamp(x)}</td><td>${x.source||"—"}</td><td><button class="fav" data-fav="${x.symbol}" title="علاقه‌مندی">${favs.has(x.symbol)?"★":"☆"}</button></td></tr>`).join("")||`<tr><td colspan="7">داده‌ای برای نمایش وجود ندارد.</td></tr>`;
}
function listRows(list){return list.slice(0,7).map(x=>`<div class="market-row"><div class="market-name"><b>${x.name_fa||x.name_en||x.symbol}</b><small>${x.symbol}</small></div><div class="market-price">${priceText(x)}</div><div class="market-change ${Number(x.change_pct??x.change)>=0?"up":"down"}">${pct(x)}</div><button class="fav" data-fav="${x.symbol}">${favs.has(x.symbol)?"★":"☆"}</button></div>`).join("")}
function renderOverview(){
 let choose=["USD_IRR_FREE","GOLD_18K_IRR","COIN_EMAMI_IRR","USDT_IRR"];
 const ids=[["stat-usd","change-usd"],["stat-gold","change-gold"],["stat-coin","change-coin"],["stat-usdt","change-usdt"]];
 choose.forEach((s,i)=>{let x=symbol(s);if(x){$(ids[i][0]).textContent=priceText(x);$(ids[i][1]).textContent=pct(x);$(ids[i][1]).className=Number(x.change_pct??x.change)>=0?"up":"down"}});
 let preferred=choose.map(symbol).filter(Boolean);$("overviewMarkets").innerHTML=listRows(preferred.concat(items.filter(x=>!choose.includes(x.symbol)).slice(0,3)));
 let movers=[...items].filter(x=>x.change_pct!=null).sort((a,b)=>Math.abs(Number(b.change_pct))-Math.abs(Number(a.change_pct))).slice(0,6);
 $("movers").innerHTML=movers.map(x=>`<div class="mover"><b>${x.name_fa||x.symbol}</b><small>${x.symbol}</small><strong class="${Number(x.change_pct)>=0?"up":"down"}">${pct(x)}</strong></div>`).join("");
 $("totalSymbols").textContent=fmt(items.length);
}
function filterPage(page,q=""){
 const query=q.toLocaleLowerCase();
 return items.filter(x=>(page==="favorites"?favs.has(x.symbol):page==="currency"?cat(x)==="currency":page==="gold"?cat(x)==="gold":page==="crypto"?cat(x)==="crypto":page==="global"?cat(x)==="global":true)&&(`${x.name_fa||""} ${x.name_en||""} ${x.symbol||""}`).toLocaleLowerCase().includes(query));
}
function renderAllTables(){
 renderRows("table-currency",filterPage("currency",$("search-currency")?.value||""));
 renderRows("table-gold",filterPage("gold",$("search-gold")?.value||""));
 renderRows("table-crypto",filterPage("crypto",$("search-crypto")?.value||""));
 renderRows("table-global",filterPage("global",$("search-global")?.value||""));
 $("favoriteList").innerHTML=listRows(filterPage("favorites"))||"هنوز موردی ذخیره نکرده‌ای.";
}
function setPage(p){
 active=p;document.querySelectorAll(".page").forEach(x=>x.classList.add("hidden"));$("page-"+p)?.classList.remove("hidden");
 document.querySelectorAll(".nav").forEach(x=>x.classList.toggle("active",x.dataset.page===p));
 $("pageTitle").textContent=p==="overview"?"داشبورد بازار":pages[p];$("crumb").textContent=pages[p];
 if(p==="admin")checkAdmin();
 if(p==="favorites")renderAllTables();
}
document.querySelectorAll("[data-page]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.page)));
document.querySelectorAll("[data-goto]").forEach(b=>b.addEventListener("click",()=>setPage(b.dataset.goto)));
document.body.addEventListener("click",e=>{let b=e.target.closest("[data-fav]");if(b){let s=b.dataset.fav;favs.has(s)?favs.delete(s):favs.add(s);localStorage.setItem("narkhad_favs",JSON.stringify([...favs]));renderOverview();renderAllTables();toast(favs.has(s)?"به علاقه‌مندی‌ها اضافه شد":"از علاقه‌مندی‌ها حذف شد")}});
async function loadMarkets(){
 try{
 const r=await fetch("/api/markets",{cache:"no-store"}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||"API unavailable");
 items=j.items||[];meta=j.meta||{};
 $("apiDot").className="ok";$("apiText").textContent="اتصال API برقرار";
 $("health").innerHTML="<b class='up'>اتصال موفق به API</b><small>قیمت‌ها از منبع عمومی دریافت شدند</small>";
 $("published").textContent=meta.published_at||"—";
 if(j.error)toast("API موقتاً خطا داشت؛ داده ذخیره‌شده نمایش داده شد");
 renderOverview();renderAllTables();
 }catch(e){$("apiDot").className="bad";$("apiText").textContent="خطا در اتصال API";$("health").innerHTML="<b class='down'>اتصال برقرار نشد</b><small>"+e.message+"</small>";toast("دریافت داده ناموفق بود؛ قیمت ساختگی نمایش داده نمی‌شود")}
}
async function loadHealth(){try{let j=await fetch("/api/health").then(r=>r.json());if(j.error)$("apiText").textContent="خطا؛ آخرین داده نگهداری شده"}catch{}}
["currency","gold","crypto","global"].forEach(p=>{let id="search-"+p;$(id)?.addEventListener("input",renderAllTables)});
$("sort-currency").addEventListener("change",()=>{let a=filterPage("currency",$("search-currency").value);if($("sort-currency").value==="price")a.sort((x,y)=>y.price-x.price);if($("sort-currency").value==="change")a.sort((x,y)=>(y.change_pct||0)-(x.change_pct||0));renderRows("table-currency",a)});
$("refreshBtn").addEventListener("click",async()=>{await loadMarkets();toast("داده‌ها بررسی شدند")});
$("exportBtn").addEventListener("click",()=>location.href="/api/export.csv");
$("themeBtn").addEventListener("click",()=>{document.body.classList.toggle("dark");localStorage.setItem("narkhad_dark",document.body.classList.contains("dark"))});
if(localStorage.getItem("narkhad_dark")==="true")document.body.classList.add("dark");
function clock(){let d=new Date();$("clock").textContent=d.toLocaleString("fa-IR",{weekday:"short",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"})}clock();setInterval(clock,30000);
function drawChart(data){
 const c=$("historyChart"),ctx=c.getContext("2d"),w=c.width=c.clientWidth*devicePixelRatio,h=c.height=280*devicePixelRatio;ctx.clearRect(0,0,w,h);
 if(!data.length){$("historyStatus").textContent="تاریخچه‌ای برای این نماد در دسترس نیست";return}
 let vals=data.map(x=>Number(x.close)).filter(Number.isFinite);if(!vals.length)return;
 let min=Math.min(...vals),max=Math.max(...vals),pad=35*devicePixelRatio,innerW=w-pad*2,innerH=h-pad*2;
 ctx.strokeStyle="#e8ebee";ctx.lineWidth=devicePixelRatio;for(let i=0;i<5;i++){let y=pad+i*innerH/4;ctx.beginPath();ctx.moveTo(pad,y);ctx.lineTo(w-pad,y);ctx.stroke()}
 ctx.strokeStyle="#b18b42";ctx.lineWidth=2*devicePixelRatio;ctx.beginPath();
 vals.forEach((v,i)=>{let x=pad+i*innerW/Math.max(1,vals.length-1),y=pad+(max-v)/Math.max(1,max-min)*innerH;i?ctx.lineTo(x,y):ctx.moveTo(x,y)});ctx.stroke();
 $("historyStatus").textContent=`${fmt(vals.length)} کندل روزانه`; $("historyMeta").textContent=`کمینه: ${fmt(min)} · بیشینه: ${fmt(max)} · آخرین بسته‌شدن: ${fmt(vals.at(-1))}`;
}
$("loadHistory").addEventListener("click",async()=>{let s=$("historySymbol").value.trim().toUpperCase();$("historyStatus").textContent="در حال دریافت تاریخچه…";try{let r=await fetch("/api/history/"+encodeURIComponent(s)),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||"not available");drawChart(j.history||[])}catch(e){$("historyStatus").textContent="تاریخچه در دسترس نیست: "+e.message;drawChart([])}});
$("convertBtn").addEventListener("click",()=>{let x=symbol($("convertSymbol").value.trim().toUpperCase()),n=Number($("convertAmount").value);$("convertResult").textContent=x&&n>=0?fmt(n*x.price)+" "+money(x):"نماد یا مقدار معتبر نیست"});
$("percentBtn").addEventListener("click",()=>{let a=Number($("oldPrice").value),b=Number($("newPrice").value);$("percentResult").textContent=a>0?fmt((b-a)/a*100)+"٪":"قیمت اولیه باید بیشتر از صفر باشد"});
$("goldCalcBtn").addEventListener("click",()=>{let x=symbol("GOLD_18K_IRR"),w=Number($("goldWeight").value);$("goldResult").textContent=x&&w>=0?fmt(x.price*w)+" تومان · ارزش خام":"قیمت طلا یا وزن معتبر نیست"});
const articles=[["آموزش ارز","پشت پرده قیمت دلار در ایران؛ نرخ ارز چگونه تعیین می‌شود؟","آشنایی با عرضه و تقاضا، سیاست‌های ارزی و نقش انتظارات در شکل‌گیری نرخ بازار."],["آموزش طلا","حباب سکه چیست و چگونه محاسبه می‌شود؟","تفاوت ارزش ذاتی سکه و قیمت معامله‌شده و عوامل اثرگذار بر فاصله این دو."],["اقتصاد","تورم چیست و چگونه قدرت خرید را تغییر می‌دهد؟","نگاهی ساده به شاخص قیمت مصرف‌کننده و اثر تورم بر پس‌انداز خانوار."],["رمزارز","تتر چیست و چرا معمولاً نزدیک یک دلار معامله می‌شود؟","آشنایی با استیبل‌کوین‌ها، پشتوانه ادعایی و ریسک‌های نگهداری."],["آموزش تحلیل","چگونه نمودار قیمت را درست بخوانیم؟","آشنایی با کندل، بازه زمانی، حجم و محدودیت تحلیل تکنیکال."],["بازار جهانی","رابطه قیمت نفت، دلار و طلا چگونه است؟","بررسی عوامل کلان اقتصادی و اینکه همبستگی‌ها همیشه ثابت نیستند."]];
$("articles").innerHTML=articles.map(a=>`<article class="article"><span>${a[0]}</span><h4>${a[1]}</h4><p>${a[2]}</p></article>`).join("");
async function checkAdmin(){try{let r=await fetch("/api/admin/status");if(r.ok){let j=await r.json();$("adminLogin").classList.add("hidden");$("adminPanel").classList.remove("hidden");$("adminStats").innerHTML=`<div><b>${fmt(j.snapshots)}</b><small>تعداد ثبت قیمت‌ها</small></div><div><b>${fmt(j.symbols)}</b><small>نمادهای ذخیره‌شده</small></div><div><b>فعال</b><small>سطح دسترسی مدیر</small></div>`;$("adminLogs").innerHTML="گزارش فعالیت اخیر: "+j.logs.map(x=>`${x.at} · ${x.action}`).join(" | ")}else{$("adminLogin").classList.remove("hidden");$("adminPanel").classList.add("hidden")}}catch{$("adminLogin").classList.remove("hidden")}}
$("loginBtn").addEventListener("click",async()=>{let r=await fetch("/api/admin/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:$("adminUser").value,password:$("adminPass").value})}),j=await r.json();if(j.ok){toast("ورود مدیر موفق بود");checkAdmin()}else $("loginError").textContent=j.error||"ورود ناموفق"});
$("logoutBtn").addEventListener("click",async()=>{await fetch("/api/admin/logout",{method:"POST"});checkAdmin();toast("از پنل خارج شدی")});
$("adminRefresh").addEventListener("click",async()=>{let r=await fetch("/api/admin/refresh",{method:"POST"}),j=await r.json();toast(j.ok?"درخواست دریافت API ارسال شد":"دسترسی مدیر لازم است");await loadMarkets();checkAdmin()});
$("adminPass").addEventListener("keydown",e=>{if(e.key==="Enter")$("loginBtn").click()});
loadMarkets();loadHealth();setInterval(loadMarkets,60000);setInterval(loadHealth,60000);
