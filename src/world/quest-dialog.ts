import { button, el, write } from './dom.ts';
import { firstPostChapter } from './post.ts';
import type { QuestEntry } from './quests.ts';

function directions(q:QuestEntry){
  if(q.id===firstPostChapter.id)
    return '先选邮路，再去取信。走北岸就去北汊口，走东海或南岛就去浮标站。邮路一经选定，本局就固定了。';
  if(q.id==='main-first'&&q.state==='active')
    return '解缆后按住右方向键向东航行。'+q.hint;
  return (q.nextStop?'下一站是'+q.nextStop+'。':'')+q.hint;
}

interface DialoguePage {
  title: string;
  speech: string;
  target?: string;
}

const harborTour:DialoguePage[]=[
  {title:'欢迎来到西湾邮埠',speech:'喵，船长！从今天起，我就是你的引航员。往后的航程我都陪着你，接支线时还有柴犬搭档来帮忙。出发前，先跟我认认这艘船吧。'},
  {title:'先看船况',target:'ship-readings',speech:'看左上角。船体告诉你还能扛多少损伤，补给决定你能在海上待多久。救援舱显示船上有几位乘客，金币可以留着进港买船具。'},
  {title:'在港务所接任务',target:'station-toggle',speech:'右下角的「港务所」能展开右侧面板，按 J 也行。在「航线与任务」里接单、交差，忘了下一站去哪儿，就回来看看任务卡。'},
  {title:'用海图找方向',target:'map-toggle',speech:'点右下角的「海图」，或按 M。图上的箭头就是你的船。想记住回去的路，可以在已经测过的水面上添加标记，设为目的地。'},
  {title:'在背包里装船具',target:'open-outfit',speech:'点「背包与装配」或按 B，就能查看道具和技能。靠港时可以把龟甲护板装进装备槽，出海遇到炮火就用得上。现在去港务所领「湾口试航」吧。'},
];

function showDialogue(kind:QuestEntry['kind']|'intro',pages:DialoguePage[],finishLabel:string,finish:()=>void){
  const dialog=el<HTMLDialogElement>('quest-dialog'),next=button('quest-next');
  dialog.dataset.kind=kind;
  write('quest-dialog-status',kind==='intro'?'已暂停':'已领取');
  let page=0;
  function clearTarget(){
    const id=dialog.dataset.tourTarget;
    if(id)el(id).classList.remove('pilot-target');
    delete dialog.dataset.tourTarget;
  }
  function renderPage(){
    clearTarget();
    const {title,speech,target}=pages[page];
    if(target){
      dialog.dataset.tourTarget=target;
      el(target).classList.add('pilot-target');
    }
    write('quest-dialog-title',title);
    write('quest-speech',speech);
    write('quest-page',(page+1)+' / '+pages.length);
    write('quest-next',page===pages.length-1?finishLabel:'下一步');
  }
  renderPage();
  next.onclick=event=>{
    if(event.detail>1)return;
    if(page<pages.length-1){
      page++;
      renderPage();
      return;
    }
    clearTarget();
    dialog.close();
    finish();
  };
  // Holding Enter to accept a task should not also dismiss the briefing.
  dialog.onkeydown=event=>{
    if(event.repeat&&(event.key==='Enter'||event.key===' '))event.preventDefault();
  };
  dialog.oncancel=event=>event.preventDefault();
  dialog.showModal();
}

export function showPilotIntro(finish:()=>void){
  showDialogue('intro',harborTour,'去领任务',finish);
}

export function showQuestDialog(q:QuestEntry,finishLabel:string,finish:()=>void){
  const goal=q.id==='main-first'&&q.state==='ready'?'引航港的抵港记录已经齐了，在这里就能交付「湾口试航」。':q.id===firstPostChapter.id?
    '这趟咱们要把首封信送到外港。路上记得点亮入口的航标，到了收件港再把信交给港务所。':q.goal;
  showDialogue(q.kind,[{title:q.title,speech:'船长，'+goal},{title:q.title,speech:directions(q)}],finishLabel,finish);
}
