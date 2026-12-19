import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const base=process.env.FOCUS_TEST_URL||'http://127.0.0.1:4173';
const b=await chromium.launch({executablePath:process.env.CHROME_BIN||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage','--disable-webgl']});
try {
  for(const width of [390,800]){
    const ctx=await b.newContext({viewport:{width,height:width===390?844:1100},isMobile:true,hasTouch:true,timezoneId:'Europe/Istanbul'});
    await ctx.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
    await ctx.addInitScript(()=>{
      if(localStorage.getItem('nevo_bus_qa')) return;
      localStorage.setItem('nevo_bus_qa','1');
      localStorage.setItem('fokus_guest_mode','true');
      localStorage.setItem('fokus_profile_v4',JSON.stringify({name:'Focus QA',userId:'',email:'',hasCompletedOnboarding:true,preferredFocusMode:'clock'}));
    });
    const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);
    await page.getByRole('button',{name:/Rastgele çalış/}).click();
    const bus=page.getByRole('button',{name:/Otobüs yolculuğu/}),air=page.getByRole('button',{name:/Uçak yolculuğu/});
    const bb=await bus.boundingBox(), ab=await air.boundingBox();assert.equal(bb.y,ab.y);assert(bb.x<ab.x);
    await bus.click();
    const d=page.getByRole('dialog');
    await d.getByRole('button',{name:/^Orta/}).click();
    await d.getByRole('button',{name:'Şehirleri seç'}).click();
    await d.getByRole('heading',{name:'Otobüs biletin hazır'}).waitFor();
    const ticket=d.locator('.bj-ticket');
    assert.match(await ticket.innerText(),/km/);
    const initial=await ticket.locator('b').allTextContents(); assert.notEqual(initial[0],initial[1]);
    await d.getByRole('button',{name:'Başka rota seç'}).click();
    await d.getByRole('heading',{name:'Otobüs biletin hazır'}).waitFor();
    assert.notDeepEqual((await ticket.locator('b').allTextContents()).sort(),initial.sort());
    await d.getByRole('button',{name:'Otobüse bin ve odaklan'}).click();
    const clouds=d.locator('.bw-clouds');
    assert.equal(await clouds.evaluate(e=>getComputedStyle(e).animationPlayState),'running');
    const t=await clouds.evaluate(e=>getComputedStyle(e).transform);
    await page.waitForTimeout(280);
    assert.notEqual(await clouds.evaluate(e=>getComputedStyle(e).transform),t);
    await d.locator('[data-bus-progress]').waitFor();
    if(process.env.NEVO_SCREENSHOTS)await page.screenshot({path:`${process.env.NEVO_SCREENSHOTS}/bus-${width}.png`});
    await d.getByRole('button',{name:'Mola ver'}).click();
    assert.equal(await clouds.evaluate(e=>getComputedStyle(e).animationPlayState),'paused');
    const left=await d.getByRole('timer').innerText();
    await page.reload();await page.getByRole('button',{name:/Yolculuğa dön/}).click();
    await d.getByRole('button',{name:'Devam et'}).waitFor();
    assert.equal(await d.getByRole('timer').innerText(),left);
    await d.getByRole('button',{name:'Devam et'}).click();
    await page.waitForTimeout(5300);
    await d.getByRole('button',{name:'Kapat',exact:true}).click();
    await d.getByRole('button',{name:'Yolculuğu bitir ve süreyi kaydet'}).click();
    await page.getByRole('button',{name:/Bu hafta.*İstatistikleri aç/}).getByText('1 seans').waitFor();
    assert.deepEqual(errors,[]);
    await ctx.close();console.log(`Bus ${width}px: side-by-side choices, city reroll, scenery motion/pause, reload and one stats record verified.`);
  }
}finally{await b.close();}
