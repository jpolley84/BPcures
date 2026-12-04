// Styles for the Private Assessment homepage ('/'). Everything is scoped under
// .pa so nothing leaks to /quiz or any other route. Scroll-craft build,
// 2026-11-30: chaptered editorial grammar. Only transform and opacity animate.
// The resting state (no JS, or reduced motion) is the complete page: every
// custom property below has its final value as the default.
export const CSS = String.raw`
.pa{--navy:#0b1d35;--navy-2:#12294a;--blue:#326d89;--gold:#c4a66d;--gold-ink:#8a6c3b;--ice:#f3f7fa;--ice-2:#eaf1f5;--paper:#fbfcfd;--slate:#526273;--line:#dce5eb;--serif:Georgia,'Times New Roman',serif;--sans:Arial,Helvetica,sans-serif;--ease:cubic-bezier(.23,1,.32,1);--hair:#c4a66d73;--card-edge:1px solid #c4a66d8c;--card-shadow:0 1px 0 #ffffffcc inset,0 24px 40px -24px #0b1d3580,0 2px 6px #0b1d3524;--wrapw:min(1160px,calc(100% - 96px));background:var(--paper);color:var(--navy);font-family:var(--sans);font-size:16px;line-height:1.65;overflow-x:clip;-webkit-font-smoothing:antialiased}
.pa *{box-sizing:border-box}
.pa a{color:inherit}
.pa ::selection{background:var(--gold);color:var(--navy)}
.pa button:focus-visible,.pa a:focus-visible{outline:3px solid var(--blue);outline-offset:5px;border-radius:3px}
.pa .wrap{width:min(1160px,calc(100% - 96px));margin:auto}
.pa h1,.pa h2,.pa h3,.pa p{margin:0}
.pa h1,.pa h2,.pa h3{font-family:var(--serif);font-weight:400;line-height:1.1;letter-spacing:-.035em;text-wrap:balance}
.pa p{color:var(--slate);text-wrap:pretty}
.pa .eyebrow{font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.5;text-transform:uppercase;color:var(--blue)}

/* masthead */
.pa .mast{background:var(--paper);border-bottom:1px solid #e8edf0;position:relative;z-index:3}
.pa .mast .wrap{display:flex;align-items:center;justify-content:space-between;padding:22px 0}
.pa .wordmark{font-weight:800;font-size:32px;line-height:1;letter-spacing:-2px;text-decoration:none}
.pa .wordmark .blue{color:var(--blue)}
.pa .wordmark small{font-size:19px;letter-spacing:-.7px}
.pa .byline{font-size:11px;font-weight:700;letter-spacing:1.2px;line-height:1.5;text-transform:uppercase}

/* button */
.pa .cta{display:inline-flex;align-items:center;justify-content:center;gap:13px;background:var(--gold);color:var(--navy);border:0;border-radius:3px;text-decoration:none;font-weight:700;font-size:15px;padding:16px 23px;min-height:54px;cursor:pointer;font-family:var(--sans);box-shadow:0 1px 0 #ffffff55 inset,0 10px 22px -12px #0b1d3580;transition:transform .16s var(--ease),background-color .16s var(--ease),box-shadow .16s var(--ease)}
.pa .cta span{display:inline-block;transition:transform .16s var(--ease)}
.pa .cta:active{transform:scale(.97)}
@media(hover:hover) and (pointer:fine){.pa .cta:hover{background:#cdb07a;transform:translateY(-1px);box-shadow:0 1px 0 #ffffff66 inset,0 14px 26px -12px #0b1d35a0}.pa .cta:hover span{transform:translateX(4px)}}

/* hero: type on paper, a portrait built from planes */
.pa .hero{position:relative;overflow:hidden;padding:clamp(26px,5vh,52px) 0 clamp(36px,7vh,76px);background:radial-gradient(70% 90% at 82% 38%,#e9f1f6 0%,transparent 68%),var(--paper)}
.pa .hero .wrap{display:grid;grid-template-columns:minmax(0,1.06fr) minmax(0,.94fr);gap:clamp(28px,5vw,72px);align-items:center;position:relative;z-index:2}
.pa .hero h1{font-size:clamp(38px,4.3vw,62px);margin:17px 0 20px;letter-spacing:-.038em}
.pa .hero h1 span{color:var(--blue)}
.pa .audience{font-size:14px;margin-top:9px}
.pa .hero .intro{font-size:18px;max-width:510px}
.pa .hero .cta{margin-top:26px}
.pa .micro{font-size:12px;color:#5b6c7b;margin-top:11px}

.pa .pstage{position:relative;aspect-ratio:4/5;width:min(100%,calc((100vh - 190px)*.8));min-width:300px;margin-left:auto;max-width:520px}
.pa .pstage>*{position:absolute;will-change:transform}
.pa .parch-back{left:12%;top:7%;width:88%;height:93%;background:var(--navy);border-radius:999px 999px 10px 10px;transform:translate3d(calc(var(--mx,0)*-6px),calc(var(--hp,0)*-14px + var(--my,0)*-4px),0);z-index:1;box-shadow:0 30px 50px -28px #0b1d3590}
.pa .parch-photo{left:0;top:0;width:88%;height:93%;border-radius:999px 999px 10px 10px;overflow:hidden;background:#d9e2e8;z-index:2;box-shadow:0 26px 44px -22px #0b1d3566;transform:translate3d(calc(var(--mx,0)*4px),calc(var(--hp,0)*-30px),0)}
.pa .parch-photo img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;object-position:50% 12%;display:block;transform:translate3d(calc(var(--mx,0)*10px),calc(var(--hp,0)*34px + var(--my,0)*6px),0) scale(1.1)}
.pa .parch-photo::after{content:'';position:absolute;inset:auto 0 0 0;height:34%;background:linear-gradient(to top,#0b1d3566,transparent)}
.pa .parch-line{left:-5%;top:3%;width:88%;height:93%;border:1.5px solid var(--gold);border-radius:999px 999px 10px 10px;z-index:3;transform:translate3d(calc(var(--mx,0)*14px),calc(var(--hp,0)*-52px + var(--my,0)*8px),0);pointer-events:none}
.pa .vidmeta{left:-9%;bottom:3%;z-index:4;background:#fff;padding:14px 18px 14px;border-radius:3px;border:var(--card-edge);box-shadow:var(--card-shadow);font-size:14px;line-height:1.35;max-width:62%;transform:translate3d(calc(var(--mx,0)*18px),calc(var(--hp,0)*-72px + var(--my,0)*10px),0)}
.pa .vidmeta strong{display:block;font-family:var(--serif);font-weight:400;font-size:18px;letter-spacing:-.02em}
.pa .vidmeta small{display:block;color:var(--slate);font-size:12px;margin-top:3px}


/* hero dial: a big blood-pressure dial frames the portrait. Rest state = calm and finished. */
.pa .hbp{position:absolute;left:50%;top:47%;width:132%;aspect-ratio:1;margin:-66% 0 0 -66%;height:auto;overflow:visible;z-index:3;pointer-events:none;transform:translate3d(calc(var(--mx,0)*-12px),calc(var(--my,0)*-9px + var(--hp,0)*18px),0)}
.pa .hbp-bezel{stroke:var(--gold);stroke-width:1;opacity:.5}
.pa .hbp-ticks line{stroke:var(--gold);stroke-width:1.3;opacity:.55}
.pa .hbp-ticks line.maj{stroke-width:2.2;opacity:.85}
.pa .hbp-track{stroke:var(--navy);stroke-width:1;opacity:.22}
.pa .hbp-arc{stroke:var(--gold);stroke-width:2;stroke-linecap:round;stroke-dasharray:240 240;stroke-dashoffset:144}
.pa .hbp-needle{transform-origin:300px 300px;transform:rotate(-24deg)}
.pa .hbp-needle line{stroke:var(--gold);stroke-width:1.5;opacity:.9}
.pa .hbp-halo{fill:var(--gold);opacity:.28}
.pa .hbp-bead{fill:var(--gold);stroke:var(--paper);stroke-width:2.5}
.pa .parch-photo::before{content:'';position:absolute;inset:0;background:#c4572f;mix-blend-mode:multiply;opacity:0;z-index:1;pointer-events:none}
@media(prefers-reduced-motion:no-preference){
  /* needle angle t: surge to the red end, tremble, fall past calm, settle at -24deg. The arc offset is 120 - t on the same clock. */
  .pa .hbp-needle{animation:hbpNeedle 3.1s linear .15s both}
  .pa .hbp-arc{animation:hbpArc 3.1s linear .15s both,hbpCool 3.1s linear .15s both}
  .pa .hbp-halo{animation:hbpHalo 3.1s linear .15s both}
  .pa .hbp-ticks line{animation:hbpTick .5s var(--ease) calc(.15s + var(--i)*13ms) backwards}
  .pa .hbp-ticks line.hz{animation:hbpTick .5s var(--ease) calc(.15s + var(--i)*13ms) backwards,hbpHot 3.1s linear .15s both}
  .pa .hbp-bezel{animation:hbpBezel 1.2s var(--ease) .05s backwards}
  .pa .parch-back{animation:hbpRise 1.1s var(--ease) .05s backwards}
  .pa .parch-line{animation:hbpLine 1.2s var(--ease) .45s backwards}
  .pa .parch-photo img{animation:hbpSettle 2.6s var(--ease) 0s backwards}
  .pa .parch-photo::before{animation:hbpFlush 3.1s linear .15s both}
  .pa .vidmeta{animation:hbpCard 1s var(--ease) 1.5s backwards}
}
@keyframes hbpNeedle{
  0%{transform:rotate(-120deg);animation-timing-function:cubic-bezier(.2,.7,.3,1)}
  29%{transform:rotate(116deg)}
  33%{transform:rotate(111deg)}36%{transform:rotate(117deg)}39%{transform:rotate(112deg)}42%{transform:rotate(116deg);animation-timing-function:cubic-bezier(.55,0,.35,1)}
  70%{transform:rotate(-42deg);animation-timing-function:ease-in-out}
  80%{transform:rotate(-10deg);animation-timing-function:ease-in-out}
  89%{transform:rotate(-32deg);animation-timing-function:ease-in-out}
  95%{transform:rotate(-20deg);animation-timing-function:ease-in-out}
  100%{transform:rotate(-24deg)}
}
@keyframes hbpArc{
  0%{stroke-dashoffset:240;animation-timing-function:cubic-bezier(.2,.7,.3,1)}
  29%{stroke-dashoffset:4}
  33%{stroke-dashoffset:9}36%{stroke-dashoffset:3}39%{stroke-dashoffset:8}42%{stroke-dashoffset:4;animation-timing-function:cubic-bezier(.55,0,.35,1)}
  70%{stroke-dashoffset:162;animation-timing-function:ease-in-out}
  80%{stroke-dashoffset:130;animation-timing-function:ease-in-out}
  89%{stroke-dashoffset:152;animation-timing-function:ease-in-out}
  95%{stroke-dashoffset:140;animation-timing-function:ease-in-out}
  100%{stroke-dashoffset:144}
}
@keyframes hbpCool{0%,20%{stroke:#c4572f}44%{stroke:#c4572f}78%{stroke:var(--gold)}100%{stroke:var(--gold)}}
@keyframes hbpHalo{0%,40%{opacity:.5;r:20px}75%{opacity:.28;r:15px}100%{opacity:.28;r:15px}}
@keyframes hbpTick{from{opacity:0}}
@keyframes hbpHot{0%,25%{stroke:var(--gold)}32%,44%{stroke:#c4572f}72%,100%{stroke:var(--gold)}}
@keyframes hbpBezel{from{opacity:0}}
@keyframes hbpRise{from{clip-path:inset(100% 0 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes hbpLine{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}
@keyframes hbpSettle{from{scale:1.08}to{scale:1}}
@keyframes hbpFlush{0%,12%{opacity:0}30%,42%{opacity:.42}78%,100%{opacity:0}}
@keyframes hbpCard{from{translate:-18px 0;opacity:0}to{translate:0 0;opacity:1}}

/* featured in */
.pa .trust{background:var(--navy);color:#fff;text-align:center;padding:25px 0 29px;position:relative}
.pa .trust .eyebrow{color:#d6c299;font-size:10px;letter-spacing:2.5px}
.pa .media{display:grid;grid-template-columns:repeat(4,1fr);gap:26px;align-items:center;margin-top:15px}
.pa .media a{text-decoration:none;line-height:1.1;display:block;color:#fff;white-space:nowrap;opacity:.92;transition:opacity .16s var(--ease)}
@media(hover:hover) and (pointer:fine){.pa .media a:hover{opacity:1;text-decoration:underline;text-underline-offset:6px;text-decoration-thickness:1px;text-decoration-color:var(--gold)}}
.pa .trust a:focus-visible{outline-color:#fff}
.pa .thrive{font:bold 30px Georgia,serif;letter-spacing:-1.4px}
.pa .advisor{font:800 22px Arial,sans-serif;letter-spacing:1.3px}
.pa .advisor small{display:block;font-size:9px;letter-spacing:.8px;font-weight:400;margin-top:5px}
.pa .beyond{font:bold 24px Georgia,serif;letter-spacing:-.6px}
.pa .peale{font:italic 27px Georgia,serif;letter-spacing:-.5px}

/* position: one large line, three plain paragraphs, a lot of paper */
.pa .position{padding:clamp(64px,11vh,120px) 0 clamp(60px,10vh,108px);background:var(--paper)}
.pa .position .wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,.92fr);gap:clamp(32px,5vw,72px);align-items:center}
.pa .position h2{margin-bottom:22px}
.pa .monitor-card{margin:0;width:100%;max-width:480px;justify-self:center;text-align:center}
.pa .monitor-photo{display:block;width:100%;height:auto;aspect-ratio:1.15;object-fit:cover;object-position:center 53%;border-radius:5px;box-shadow:var(--card-shadow)}
.pa .monitor-note{font-size:13px;line-height:1.5;margin-top:10px;color:#445564}
.pa .journey-action{text-align:center;margin-top:clamp(22px,4vh,34px)}
@media(max-width:900px){.pa .monitor-card{max-width:none}.pa .monitor-photo{aspect-ratio:1.25}}
@media(max-width:680px){.pa .journey-action .cta{width:100%;font-size:clamp(12.5px,3.45vw,15px);padding:16px 12px;gap:8px;text-align:center}.pa .monitor-note{font-size:12px}}
.pa .position h2{font-size:clamp(32px,3.7vw,54px)}
.pa .position .body p{margin:0 0 16px;font-size:17px;max-width:540px}
.pa .position .body p:first-child{font-family:var(--serif);font-size:clamp(21px,2vw,27px);line-height:1.4;letter-spacing:-.015em;color:var(--navy);padding-bottom:22px;margin-bottom:26px;border-bottom:1px solid var(--gold)}

/* journey: an indented contents list */
.pa .journey{background:var(--ice);padding:clamp(52px,9vh,96px) 0 clamp(56px,9vh,100px)}
.pa .section-head{max-width:560px}
.pa .section-head h2{font-size:clamp(30px,3.2vw,44px);margin:0 0 8px}
.pa .steps{margin-top:clamp(20px,4vh,40px);position:relative;--rx:18px}
.pa .step{display:grid;grid-template-columns:110px minmax(0,1fr) minmax(0,330px);gap:8px 36px;align-items:baseline;padding:clamp(20px,3.4vh,34px) 0;position:relative}
.pa .step::before{content:'';position:absolute;left:0;right:0;top:0;height:1px;background:var(--gold);transform-origin:0 50%}
.pa .step:nth-of-type(2){margin-left:7%}
.pa .step:nth-of-type(3){margin-left:14%}
.pa .step .eyebrow{color:var(--gold-ink)}
.pa .step h3{font-size:clamp(46px,6.4vw,92px);letter-spacing:-.045em;line-height:1}
.pa .step p{font-size:15px;max-width:330px}
.pa.js .step[data-r]::before{transform:scaleX(0);transition:transform 1.1s var(--ease) calc(var(--d,0)*70ms)}
.pa.js .step[data-r].in::before{transform:scaleX(1)}

/* journey route: one gold line that links the three steps. At rest it is fully
   drawn. Where scroll-driven animation exists (and motion is allowed) it draws
   as the section scrolls past, with no scroll listeners. */
.pa .route{position:absolute;left:calc(var(--rx) * -1 - 1px);top:0;width:2px;height:100%;overflow:visible;pointer-events:none}
.pa .route path{fill:none;stroke:var(--gold);stroke-width:2;stroke-dasharray:1 1}
.pa .route .track{opacity:.28}
.pa .step::after{display:none;content:'';position:absolute;top:-5px;left:calc(var(--ind,0px) * -1 - var(--rx) - 5px);width:11px;height:11px;border-radius:50%;background:var(--ice);border:2px solid var(--gold);box-shadow:0 0 0 4px var(--ice)}
@supports (width:1cqw){
  .pa .steps{container-type:inline-size}
  .pa .step::after{display:block}
  .pa .step:nth-of-type(2){margin-left:7cqw;--ind:7cqw}
  .pa .step:nth-of-type(3){margin-left:14cqw;--ind:14cqw}
}
@supports (animation-timeline:view()){
  @media not (prefers-reduced-motion:reduce){
    @keyframes paRoute{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}
    @keyframes paNode{from{transform:scale(0);opacity:0}to{transform:scale(1);opacity:1}}
    .pa .steps{view-timeline:--route block}
    .pa .route .draw{animation:paRoute linear both;animation-timeline:--route;animation-range:entry 25% cover 62%}
    .pa .step{view-timeline:--stp block}
    .pa .step::after{animation:paNode linear both;animation-timeline:--stp;animation-range:entry 30% entry 90%}
  }
}

/* report: the peak. The ground goes navy and the dial finds its number */
.pa .results{background:var(--navy);color:#fff;position:relative;padding:clamp(56px,9vh,96px) 0}
.pa .results::before{content:'';position:absolute;inset:0;pointer-events:none;opacity:.07;background:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='2' stitchTiles='stitch'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>")}
.pa .results .stage{position:relative;z-index:1;background:radial-gradient(48% 62% at 72% 48%,#1a3b62 0%,transparent 72%)}
.pa .results .wrap{display:grid;grid-template-columns:.92fr 1.08fr;gap:clamp(36px,5vw,70px);align-items:center}
.pa .results .eyebrow{color:#d6c299}
.pa .results h2{font-size:clamp(32px,3.5vw,50px);margin:10px 0 18px;color:#fff}
.pa .results p{color:#c9d6e0}
.pa .results ul{padding:0;list-style:none;margin:20px 0}
.pa .results li{display:flex;align-items:baseline;gap:11px;margin:11px 0;color:#eef4f8;opacity:calc(.4 + .6*var(--l,1));transition:opacity .45s var(--ease)}
.pa .results li:before{content:'\2713';color:var(--gold);font-weight:bold;display:inline-block;transform:scale(calc(.6 + .4*var(--l,1)));transition:transform .45s var(--ease)}
.pa .results .cta{margin-top:22px}
.pa .results .cta:focus-visible{outline-color:#fff}
.pa .report-stack{position:relative;padding:0 0 36px 0;min-height:360px;display:grid;grid-template-columns:1fr 1fr;align-items:start}
.pa .sheet{background:#fff;border:var(--card-edge);border-radius:5px;box-shadow:0 1px 0 #ffffffcc inset,0 30px 46px -22px #020a14d0,0 2px 6px #020a1440;padding:20px;color:var(--navy);will-change:transform}
.pa .sheet.front{grid-column:1;grid-row:1;width:110%;z-index:2;position:relative;transform:translate3d(0,calc((1 - var(--r1,1))*74px),0) rotate(calc((1 - var(--r1,1))*-3deg))}
.pa .sheet.back{grid-column:2;grid-row:1;width:102%;justify-self:end;margin-top:72px;z-index:3;padding:18px;position:relative;transform:translate3d(0,calc((1 - var(--r2,1))*120px),0) rotate(calc((1 - var(--r2,1))*3.5deg))}
.pa .sheetbrand{font-size:10px;color:var(--blue);letter-spacing:.6px;font-weight:bold}
.pa .sample{font-size:9px;letter-spacing:1px;color:var(--slate);text-transform:uppercase}
.pa .sheet h4{font-family:var(--serif);font-size:20px;font-weight:400;line-height:1.2;margin:10px 0 8px}
.pa .sheet p{font-size:11px;line-height:1.5;color:var(--slate)}
.pa .sheet .rule{height:1px;background:#e3e9ee;margin:12px 0}
.pa .gauge{width:100%;display:block;overflow:visible}
.pa .needle{transform-box:view-box;transform-origin:140px 116px;transform:rotate(var(--na,0deg))}
.pa .minihead{font-size:11px;font-weight:700;line-height:1.3;margin:8px 0 4px}
.pa .reportitem{display:grid;grid-template-columns:5px 1fr;gap:8px;margin:13px 0}
.pa .reportitem .stripe{border-radius:2px;background:#d3b875}
.pa .reportitem.r2 .stripe{background:#c4776d}
.pa .reportitem.r3 .stripe{background:#80aa96}
.pa .reportitem b{display:block;font-size:11px}
.pa .reportitem p{margin:3px 0 0}
.pa .report-stack .sample-note{grid-column:1/-1;color:#b4c3d0;font-size:11px;align-self:end;text-align:center;margin-top:13px}

/* about */
.pa .about{padding:clamp(56px,10vh,108px) 0;background:var(--paper)}
.pa .about .wrap{display:grid;grid-template-columns:270px minmax(0,1fr);gap:clamp(36px,6vw,80px);align-items:start;max-width:1040px}
.pa .about-photo{position:relative;text-align:left;padding:0 0 0 14px}
.pa .about-photo .frame{position:relative;aspect-ratio:4/5;border-radius:999px 999px 8px 8px;overflow:hidden;background:#d9e2e8;box-shadow:var(--card-shadow)}
.pa .about-photo .frame img{width:100%;height:100%;object-fit:cover;object-position:50% 14%;display:block}
.pa .about-photo .outline{position:absolute;left:0;top:-10px;width:calc(100% - 14px);aspect-ratio:4/5;border:1.5px solid var(--gold);border-radius:999px 999px 8px 8px;pointer-events:none}
.pa .about-photo strong{display:block;font-family:var(--serif);font-weight:400;font-size:20px;letter-spacing:-.02em;margin-top:18px}
.pa .about-photo small{font-size:12px;color:var(--slate);letter-spacing:.2px}
.pa .about h2{font-size:clamp(30px,3.2vw,44px);margin-bottom:18px}
.pa .about p{margin:12px 0;font-size:16px;max-width:620px}
.pa .about p.opener{font-family:var(--serif);font-style:italic;font-size:clamp(28px,3vw,40px);line-height:1.1;letter-spacing:-.03em;color:var(--blue);margin:0 0 8px}
.pa .about p strong{color:var(--navy)}

/* close: resolve and hold */
.pa .closing{background:var(--ice-2)}
.pa .closing .wrap{display:grid;grid-template-columns:1.2fr .8fr;align-items:center;gap:30px;padding:clamp(48px,9vh,92px) 0}
.pa .closing h2{font-size:clamp(36px,4.6vw,64px);margin-bottom:26px;letter-spacing:-.04em}
.pa .cuff{width:min(100%,380px);display:block;justify-self:center;overflow:visible;transform:translate3d(0,calc((1 - var(--cp,1))*46px),0) rotate(calc((1 - var(--cp,1))*-4deg))}
.pa .cuff .digits{opacity:calc(.12 + .88*var(--cd,1))}

/* foot */
.pa .foot{padding:24px 0 29px;text-align:center;background:var(--paper)}
.pa .foot p{font-size:11px;max-width:820px;margin:auto;line-height:1.6}
.pa .legal{display:flex;justify-content:center;gap:18px;flex-wrap:wrap;margin-top:12px;font-size:11px;color:var(--slate)}

/* cohesion: the hero's navy and gold carry through the page. One hairline opens
   each section (a short gold lead, then a quiet rule), one gold tick opens each
   heading, and the foot closes on navy like the featured-in band. No copy, no
   new elements: pseudo-elements only. */
.pa .journey,.pa .about,.pa .closing,.pa .foot,.pa .results,.pa .trust{position:relative}
.pa .journey::before,.pa .about::before,.pa .closing::before,.pa .foot::before,.pa .results::after{content:'';position:absolute;top:0;left:calc((100% - var(--wrapw))/2);width:var(--wrapw);height:1px;background:linear-gradient(90deg,var(--gold) 0 56px,var(--hair) 56px);pointer-events:none;z-index:2}
.pa .results::after{background:linear-gradient(90deg,var(--gold) 0 56px,#c4a66d59 56px)}
.pa .trust::before{content:'';position:absolute;top:0;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--hair) 18%,var(--hair) 82%,transparent);pointer-events:none}
.pa .position h2::before,.pa .section-head h2::before,.pa .about h2::before{content:'';display:block;width:36px;height:2px;background:var(--gold);margin-bottom:18px}
.pa .foot{background:var(--navy);padding:30px 0 34px}
.pa .foot p{color:#a9bac9}
.pa .legal,.pa .legal a{color:#c9d6e0}
.pa .foot a:focus-visible{outline-color:#fff}
@media(hover:hover) and (pointer:fine){.pa .legal a:hover{color:#fff;text-decoration-color:var(--gold)}}
/* motion states, only when the script runs (never under reduced motion) */
.pa.js [data-r]{opacity:0;transform:translate3d(0,16px,0)}
.pa.js [data-r].in{opacity:1;transform:none;transition:opacity .75s var(--ease) calc(var(--d,0)*70ms),transform .75s var(--ease) calc(var(--d,0)*70ms)}
.pa.js .step[data-r].in{transition:opacity .75s var(--ease) calc(var(--d,0)*70ms),transform .75s var(--ease) calc(var(--d,0)*70ms)}
@media(min-width:900px) and (min-height:620px){
  .pa.js .results{height:260vh;padding:0}
  .pa.js .results .stage{position:sticky;top:0;height:100vh;display:flex;align-items:center}
  .pa.js .results .stage .wrap{width:min(1160px,calc(100% - 96px))}
}

@media(max-width:900px){.pa{--wrapw:calc(100% - 64px)}.pa .wrap{width:calc(100% - 64px)}.pa .thrive{font-size:25px}.pa .advisor{font-size:18px}.pa .beyond{font-size:20px}.pa .peale{font-size:23px}.pa .media{gap:12px}.pa .results .wrap{gap:36px}.pa .about .wrap{grid-template-columns:210px 1fr;gap:35px}.pa .sheet{padding:15px}.pa .sheet.back{padding:13px}.pa .step{grid-template-columns:90px minmax(0,1fr)}.pa .step p{grid-column:2}.pa .position .wrap{grid-template-columns:1fr}}
@media(max-width:680px){
  .pa{--wrapw:calc(100% - 40px)}
  .pa .wrap{width:calc(100% - 40px)}
  .pa .mast .wrap{padding:17px 0}.pa .wordmark{font-size:27px}.pa .wordmark small{font-size:16px}.pa .byline{font-size:10px}
  .pa .hero{padding:30px 0 44px}
  .pa .hero .wrap{grid-template-columns:1fr;gap:34px}
  .pa .hero h1{font-size:clamp(35px,9.6vw,50px);margin:14px 0}
  .pa .hero .intro{font-size:17px}
  .pa .hero .cta,.pa .results .cta,.pa .closing .cta{width:100%;font-size:clamp(12.5px,3.45vw,15px);padding:16px 12px;gap:8px;text-align:center}
  .pa .micro{text-align:center;font-size:11px}
  .pa .pstage{width:min(78%,330px);min-width:0;margin:6px auto 0}
  .pa .hbp{width:122%;margin:-61% 0 0 -61%}
  .pa .vidmeta{left:-14%;bottom:2%;max-width:72%;padding:11px 14px}
  .pa .vidmeta strong{font-size:16px}
  .pa .media{grid-template-columns:repeat(2,1fr);gap:23px 12px}.pa .trust{padding:21px 0 25px}
  .pa .position{padding:48px 0}.pa .position .wrap{gap:20px}
  .pa .journey{padding:44px 0}
  .pa .steps{--rx:12px}.pa .step{grid-template-columns:1fr;gap:4px;padding:18px 0;margin-left:0!important;--ind:0px!important}
  .pa .step p{grid-column:1;font-size:15px;max-width:none}
  .pa .step h3{font-size:clamp(44px,13vw,60px)}
  .pa .results{padding:44px 0}.pa .results .wrap{grid-template-columns:1fr;gap:30px}
  .pa .report-stack{min-height:0;padding:0;max-width:480px;width:100%;margin:auto;grid-template-columns:1fr}
  .pa .sheet.front{width:90%;grid-column:1/-1;grid-row:1}.pa .sheet.back{width:90%;grid-column:1/-1;grid-row:2;margin-top:-10px}.pa .report-stack .sample-note{grid-row:3}
  .pa .sheet h4{font-size:17px}.pa .sheet p{font-size:10px}
  .pa .about{padding:48px 0}.pa .about .wrap{grid-template-columns:1fr;gap:28px}
  .pa .about-photo{width:210px;justify-self:center}
  .pa .closing .wrap{grid-template-columns:1fr;text-align:center;padding:48px 0;gap:22px}
  .pa .cuff{max-width:250px}.pa .foot{padding:20px 0}
}
@media(min-width:681px) and (max-width:820px){.pa .media{grid-template-columns:repeat(2,1fr);gap:20px}.pa .results .wrap{gap:24px}.pa .report-stack .sheet h4{font-size:17px}}
@media(max-width:380px){.pa{--wrapw:calc(100% - 32px)}.pa .wrap{width:calc(100% - 32px)}.pa .media .thrive{font-size:22px}.pa .media .beyond{font-size:18px}.pa .media .peale{font-size:20px}}

/* stat band (2026-12-01): navy cards, gold count-up numbers, bar meters */
.pa .stats{background:var(--navy);color:#eaf1f7;padding:clamp(52px,9vh,96px) 0}
.pa .stats .eyebrow{color:#d6c299}
.pa .stats h2{font-size:clamp(27px,3.1vw,42px);color:#fff;margin:10px 0 0;max-width:760px}
.pa .statgrid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;margin-top:clamp(26px,4vh,40px)}
.pa .stat{background:var(--navy-2);border:1px solid #c4a66d47;border-radius:5px;padding:24px 22px 18px;display:flex;flex-direction:column;gap:7px;transition:transform .6s var(--ease),opacity .6s var(--ease)}
.pa .stat.pre{transform:translate3d(0,14px,0);opacity:.35}
.pa .stat .num{font-family:var(--serif);font-size:clamp(42px,4.6vw,60px);line-height:1;color:var(--gold);font-variant-numeric:tabular-nums;letter-spacing:-.02em}
.pa .stat .num small{font-size:.5em;letter-spacing:0}
.pa .stat .lbl{font-size:15px;line-height:1.45;color:#eaf1f7}
.pa .stat .src{font-size:11px;line-height:1.45;color:#9fb3c7;margin-top:auto;padding-top:10px}
.pa .meter{height:6px;background:#ffffff1f;border-radius:3px;overflow:hidden;margin-top:6px}
.pa .meter i{display:block;height:100%;width:var(--w);background:var(--gold);transform-origin:0 50%;transition:transform 1.4s var(--ease)}
.pa .stat.pre .meter i{transform:scaleX(0)}
.pa .people{display:flex;gap:6px;margin-top:6px}
.pa .people span{width:16px;height:22px;border-radius:8px 8px 3px 3px;background:#ffffff2e;transition:background-color .45s var(--ease) .5s}
.pa .people span.on{background:var(--gold)}
.pa .stat.pre .people span.on{background:#ffffff2e}
@media(max-width:760px){.pa .stats{padding:44px 0}.pa .statgrid{grid-template-columns:1fr;gap:14px}.pa .stat{padding:20px 18px 16px}}

/* sticky bottom CTA (2026-12-01): fixed, so it never shifts the layout.
   Hidden state is visibility:hidden, so it takes focus only when shown. */
.pa .stickybar{position:fixed;left:0;right:0;bottom:0;z-index:40;display:flex;justify-content:center;padding:10px 14px calc(10px + env(safe-area-inset-bottom,0px));background:#fbfcfdf2;border-top:1px solid var(--line);box-shadow:0 -12px 28px -20px #0b1d3580;transition:transform .35s var(--ease),opacity .35s var(--ease),visibility 0s}
.pa .stickybar.hide{transform:translate3d(0,110%,0);opacity:0;visibility:hidden;pointer-events:none;transition:transform .35s var(--ease),opacity .35s var(--ease),visibility 0s .35s}
.pa .stickybar .cta{width:100%;max-width:440px;margin:0}
.pa .foot{padding-bottom:calc(29px + 76px + env(safe-area-inset-bottom,0px))}
@media(max-width:680px){.pa .foot{padding-bottom:calc(20px + 76px + env(safe-area-inset-bottom,0px))}}
@media(prefers-reduced-motion:reduce){.pa *{transition:none!important;animation:none!important}}

/* 2026-12-03: Annie V7.1 copy additions */
.pa .hero .blindspots{font-family:var(--serif);font-size:clamp(25px,2.7vw,36px);font-weight:600;line-height:1.22;letter-spacing:-.035em;color:#87682e;margin:0 0 10px}
.pa .hero .blindspots + .intro{margin-top:0}
.pa .hero .micro-secondary{font-weight:400;font-size:11px;margin-top:3px;color:var(--slate)}
.pa .media{grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:26px 22px}
.pa .media small{display:block}
.pa .media .trail{font:800 15px/1.1 Arial,sans-serif;letter-spacing:-.4px}
.pa .media .trail small{font:700 11px/1.1 Arial,sans-serif;letter-spacing:3px;margin-top:5px}
.pa .media .goout{font:800 23px/1 Arial,sans-serif;letter-spacing:-1.5px;white-space:nowrap}
.pa .media .goout span{font-weight:400}
.pa .media .healthy,.pa .media .wellness{font:20px/1.05 Georgia,serif}
.pa .media .healthy span,.pa .media .wellness span{font-style:italic}
.pa .media .healthy span,.pa .media .beyond span{display:block}
.pa .media .healing{font:700 20px/1 Arial,sans-serif;letter-spacing:2px}
.pa .media .healing small{font:400 12px/1 Arial,sans-serif;letter-spacing:4px;margin-top:6px}
.pa .insight-blur{filter:blur(3.3px);user-select:none;pointer-events:none;opacity:.74;overflow:hidden}
.pa .sr{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
.pa .credentials{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:19px 0 0;padding:16px 0 0;border-top:1px solid var(--line);text-align:center;gap:8px}
.pa .credentials strong{display:block;font:400 28px/1.1 var(--serif);letter-spacing:-.8px;color:var(--blue);margin-bottom:7px}
.pa .credentials span{display:block;color:var(--slate);font-size:11px;line-height:1.35}
.pa .credentials>div+div{border-left:1px solid var(--line)}
.pa .closing .closing-urgency{font-size:16px;max-width:530px;margin:-5px 0 20px}
.pa .privacy-reassurance{font-size:12px;line-height:1.6;margin:0 auto 12px;max-width:680px}
.pa .privacy-reassurance a{color:var(--blue);text-decoration:underline}
@media(max-width:680px){.pa .hero .blindspots{font-size:clamp(24px,6.6vw,29px)}.pa .media{grid-template-columns:repeat(2,1fr)}.pa .credentials strong{font-size:23px}.pa .credentials span{font-size:9px}.pa .closing .closing-urgency{margin:0 auto 18px;font-size:15px}}
`;
