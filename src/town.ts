import { legacyGear as gear, legacyAids as aids, slots, isAid, type LegacyGear as Gear, type Slot, fish, stages, skillIds } from './game/campaign.ts';
import { difficulties, health, rescueGoal, passed, type State } from './game/game.ts';
import { canEquip, packedInventory, type Logbook } from './game/save.ts';
import { waters } from './game/waters.ts';

export function renderTown(s: State, book: Logbook) {
  const index = s.level - 1;
  const stage = stages[index];
  const collection = book.seals[index];
  const stock = packedInventory(book);
  const text = (id: string, value: string) => { document.getElementById(id)!.textContent = value; };
  text('town-name', waters[index].ports[1]);
  text('town-result', stage.name + ' · ' + difficulties[s.difficulty].name + ' · ' +
    (passed(s) ? '救援完成' : '交接目标未达成'));
  text('town-score', String(s.score));
  text('town-best', String(book.best[index] ?? '—'));
  text('town-rescued', (s.priorDelivered+s.delivered) + ' / ' + rescueGoal(s));
  text('town-health', health(s) + ' / 12');
  text('town-lights', (s.completedLights+s.marks.filter(mark => mark !== 'miss').length) + ' / '+(5*(s.reach+1)));
  text('town-seals', '本港成就 ' + collection.length + ' / ' + skillIds.length);
  text('town-skills', '背包 · ' + Object.values(stock).reduce((a,b)=>a+b,0) + ' 件');
  const list = document.getElementById('town-collection')!;
  list.replaceChildren(...skillIds.map(id => {
    const entry = document.createElement('li');
    const title = document.createElement('strong'), detail = document.createElement('p');
    const discovered = collection.includes(id), def = fish[id];
    title.textContent = discovered ? def.achievement : '未发现的成就';
    detail.textContent = discovered ? def.condition + '。' + def.name + ' · ' + def.effect + '，库存 ' + stock[id] + ' 件。' : def.hint;
    entry.append(title, detail);
    if (book.fresh.includes(id)) {
      const badge = document.createElement('small');
      badge.textContent = '新发现 · '+def.name+' +1';
      title.append(' ', badge);
    }
    return entry;
  }));
  renderLoadout(book,slot => document.getElementById('equip-'+slot) as HTMLSelectElement);
  const knownAids = (Object.keys(aids) as (keyof typeof aids)[]).filter(id=>(id==='cruise' || book.seals.some(port=>port.includes(aids[id].seal))));
  text('town-aids',knownAids.map(id=>aids[id].name+' · '+aids[id].effect+'（永久，冷却 '+aids[id].cooldown/1000+' 秒）').join('。'));
  text('equipped-effects',s.loadout.flatMap(id=>id ? [gear[id].name+' · '+gear[id].effect] : []).join('。'));
  document.getElementById('town-next')!.hidden = !passed(s) || s.level === stages.length;
}

export function renderLoadout(book:Logbook, selectFor:(slot:Slot)=>HTMLSelectElement) {
  const s = book.voyage, stock = packedInventory(book);
  for (const slot of slots) {
    const select = selectFor(slot);
    select.disabled = s.rounds[slot]>0;
    if (select.disabled) {
      select.replaceChildren(new Option(fish.flyingfish.name+' · 已开舱，剩 '+s.rounds[slot]+' 轮','flyingfish'));
      continue;
    }
    const options = [new Option('空槽','')];
    for (const id of Object.keys(gear) as Gear[]) {
      const owned = isAid(id) ? (id==='cruise' || book.seals.some(port=>port.includes(aids[id].seal))) : stock[id]>0;
      if (!owned) continue;
      const available = canEquip(book,slot,id);
      const kind = isAid(id) ? '永久辅助' : '道具 ×'+stock[id];
      const label = gear[id].name+' · '+kind+(available?'':'（已占用）');
      const option = new Option(label,id);
      option.disabled = !available;
      options.push(option);
    }
    select.replaceChildren(...options);
    select.value = s.loadout[slot] ?? '';
  }
}
