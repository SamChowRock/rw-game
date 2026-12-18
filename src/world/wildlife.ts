import type { Period } from './daylight.ts';

// These keys are also the permanent ids in the captain's notebook.
function animal(name:string,detail:string,offRouteOnly=false,period?:'day'|'night'){
  return {family:'wildlife',name,detail,offRouteOnly,period} as const;
}

const shared={
  terns:animal('湾口燕鸥','燕鸥贴着浪尖飞，忽然收翅扎进水里。'),
  shoal:animal('银鳞鱼群','船舷边闪起一片银光，小鱼正齐齐转向。'),
};
const west={
  mullet:animal('金眼鲻鱼','一条鲻鱼跳出水面，金色的眼圈闪了一下。落水的响声惊起了第二条。'),
  sandpiper:animal('浪脚矶鹬','浪头一退，小鸟便追着水边跑。停下来啄食时，尾巴还在一点一点地摆。'),
  moonJelly:animal('月轮水母','透过薄薄的圆伞，能看见四枚淡紫色的月牙。伞沿一收，它就向前挪一点。'),
  pipefish:animal('青带海龙','细长的身子顺着草叶摇摆，只有背上一小片鳍在不停地扇。'),
  blueCrab:animal('蓝钳梭子蟹','蓝钳子举得高高的，最后一对扁脚像两把小桨，划着它横过船影。'),
  porpoise:animal('湾背江豚','水下鼓起一道圆滑的灰背。听见短短一声换气，它已经从另一舷游走了。'),
  anchovy:animal('青背鳀群','一线青蓝贴着水面散开，分两路绕过船头，又在船尾合成一股。'),
  seaHare:animal('紫绒海兔','紫色的小耳朵刚从藻丛里露出来，两片裙边便慢慢扇开了。',true),
  starfish:animal('橘斑海星','清水底下，橘色的腕足攀在一只贝壳上。等船漂过去，贝壳已经翻了个面。',true),
  seahorse:animal('藻叶海马','浪把海草梳向一边，一匹小海马仍直着身子，卷尾牢牢勾住草茎。',true),
};
const inner={
  kingfisher:animal('蓝背翠鸟','一道蓝光从浮标上直扎进水里。等它飞回原处，长嘴里已经多了一条银色的小鱼。',false,'day'),
  fireflySquid:animal('萤火鱿','几粒蓝光在船舷边一明一灭。小鱿把腕足一收，那几粒光就一起滑向了水底。',false,'night'),
  mackerel:animal('波纹鲭','鱼背的深色波纹和水纹接在一起。直到它翻身，才看见一道雪白的肚皮。'),
  cormorant:animal('晒翅鸬鹚','刚潜过水的鸬鹚爬上浮木，迎风张开黑翅，好半天也没起飞。'),
  cuttlefish:animal('墨云乌贼','一道深纹从头跑到尾。留在原地的墨团还没散，乌贼早已倒着游远了。'),
  grebe:animal('双冠水鸟','两簇黑冠羽在浪里时隐时现。大鸟一偏头，背上的小脑袋也跟着转了过来。'),
  seaBass:animal('花背海鲈','花背海鲈静静顶着水流，忽然甩尾，把一群小虾赶出了水面。'),
  seaOtter:animal('抱贝海獭','海獭仰面躺在水上，用一块小石头在胸前敲贝壳。敲一会儿，便停下来听听。'),
  prawn:animal('玻璃长臂虾','两根长须在水里交错，循着须尖往回看，才找着那几乎透明的虾身。'),
  combJelly:animal('虹带栉水母','阳光一斜，透明小球上便有几道彩虹轮流亮起，从一头流向另一头。',true),
  ribbonfish:animal('镜带鱼','银亮的长带竖悬在深水里，背鳍细细起伏，像镜子上淌过一层雨。',true),
  horseshoe:animal('蓝血鲎','一顶圆盔在沙底缓缓挪动。长尾划过细沙，留下笔直的一道浅沟。',true),
};
const north={
  harpSeal:animal('琴纹海豹','它翻身晒背，两道深色的弧纹恰好合成一把竖琴。浪一来，冰沿上只剩下一串水珠。',false,'day'),
  polarJelly:animal('极光水母','伞沿泛着冷绿的光，几缕紫色的触手在下面舒展开来。水面一晃，像一小片极光。',false,'night'),
  seals:animal('峡湾海豹','几颗圆脑袋探出冷水，朝邮船张望。'),
  puffins:animal('北岸海鹦','橘喙海鹦扑打着短翅，从浪面一跃而起。'),
  cod:animal('雪颏鳕鱼','鳕鱼贴着浅底逆流游动，下巴上一根浅色短须不时扫过石缝。'),
  auk:animal('刀嘴海雀','黑白相间的小鸟把厚喙往胸前一压，张着双翅飞进了水下。'),
  orca:animal('白鞍虎鲸','高高的背鳍切开冷水，鳍后露出一块浅色鞍斑。远处也浮起一块。'),
  herring:animal('冰蓝鲱群','深蓝色的鱼群挤成一团，海鸟一头扎下去，鱼群中央就豁开一个圆洞。'),
  walrus:animal('长牙海象','两根长牙先探过浮冰，紧跟着是一张沾满水珠的胡子脸。'),
  eider:animal('绒羽海鸭','海鸭从浪里衔起一只贻贝。它仰了仰脖子，整只贝就不见了。'),
  beluga:animal('白鲸','白鲸把圆额头探出水面，转头望了望船舷。水下传来一串短哨音。'),
  lionJelly:animal('赤鬃水母','红褐色的大伞后面拖着长长的细丝。水流拐弯时，整片鬃毛才慢慢铺开。',true),
  narwhal:animal('螺角鲸','冰隙里斜斜升起一根带螺纹的长牙，随后才看清水下斑驳的鲸背。',true),
  seaAngel:animal('冰海天使','透明的小翅膀上下拍动，托着一点橘红，在冷水里慢慢升起。',true),
};
const east={
  sailfish:animal('金帆旗鱼','船边忽然又升起一面金边的蓝帆。旗鱼收起背鳍，长喙划开浪头，一下便超过了船首。',false,'day'),
  hatchetfish:animal('银斧鱼','一排小灯在水下缓缓上升。它侧过身，露出银斧般的肚子，一双大眼睛直望着水面。',false,'night'),
  whale:animal('外海鲸尾','鲸尾露出水面，潜下时留下一圈平滑的水纹。'),
  flyingFish:animal('飞鱼掠浪','几条飞鱼展开胸鳍，滑过两道浪脊。'),
  albatross:animal('长翼信天翁','信天翁贴着浪谷滑下去，再借风爬回浪尖。绕船一圈，长翅几乎没动。'),
  tuna:animal('蓝鳍金枪鱼','一排黄色小鳍划过深蓝的水，月牙尾一摆，转眼就赶到了船头。'),
  dolphin:animal('旋纹海豚','海豚从船首浪里跃起，在空中转了个身。落水的白沫还没散，它又追了上来。'),
  sunfish:animal('翻车鱼','大圆盘侧躺着晒太阳，背鳍在水面上摇来晃去，几条小鱼正忙着给它清理身体。'),
  squid:animal('箭鱿','两片三角鳍贴紧身子，箭鱿便像离弦的箭，倒着蹿过了浪花。'),
  hammerhead:animal('双髻鲨','宽扁的头左右摆动，两端的眼睛从船影下掠过。'),
  manta:animal('黑翼蝠鲼','一对黑翼从船底舒展开来。它翻了一圈，露出雪白的腹面。'),
  oarfish:animal('绯冠皇带鱼','几缕红色冠丝浮上海面，水下一条长长的银带垂进看不清的深处。',true),
  nautilus:animal('条纹鹦鹉螺','褐白相间的螺壳下伸出一簇细腕，喷出一股水后，壳朝前退进了暗处。',true),
  lanternfish:animal('星点灯笼鱼','船影遮住亮光，鱼腹下两排小灯才显出来。鱼群一转，星点也跟着拐了弯。',true),
};
const south={
  seaKite:animal('斑翼鹰魟','浅滩上掠过一道菱形的影子。两翼轻轻一扇，背上的白斑就像撒在蓝布上的贝壳。',false,'day'),
  starShrimp:animal('星砂虾','两根细长的须先探出礁缝。小虾弓起腰，尾边几颗金色的光点便挤到了一起。',false,'night'),
  turtles:animal('南岛海龟','海龟伸出头换气，又划动前鳍潜入碧水。'),
  egrets:animal('红树白鹭','白鹭舒开长翼，掠过浅滩去找下一处落脚点。'),
  clownfish:animal('橘环小丑鱼','海葵的触手随浪分开，一条橘白相间的小鱼钻出来，又折回原来的缝里。'),
  parrotfish:animal('翡翠鹦嘴鱼','青绿色的鱼嘴在礁石上刮过，身后落下一小阵白沙。'),
  puffer:animal('刺球鲀','圆滚滚的刺球慢慢瘪了下去，贴平了尖刺，扇着两片小鳍游开。'),
  pelican:animal('囊嘴鹈鹕','大嘴从水里兜起满满一袋，沿着嘴边漏尽海水，才把小鱼咽下去。'),
  ray:animal('蓝点魟','沙里露出几颗亮蓝的斑点。薄薄的身子一起伏，细沙便从背上滑了下来。'),
  butterflyfish:animal('月斑蝶鱼','尾边的黑斑像只大眼睛。等它钻进珊瑚丛，才发觉刚才认反了头尾。'),
  octopus:animal('珊瑚章鱼','章鱼伸出一条腕探过礁缝，身上的花纹跟着脚下的珊瑚换了颜色。'),
  seaSlug:animal('焰边海蛞蝓','亮橙色的裙边在水里翻卷，背上的一簇小鳃像火苗一样轻颤。',true),
  jellyfish:animal('金伞水母','金色小伞一开一合。云影移过海面，伞群慢慢聚到还有阳光的那一侧。',true),
  whaleShark:animal('棋斑鲸鲨','一张宽嘴平贴水面滤食，背上的白点一排排从船边经过，好久才看见尾巴。',true),
};

export const wildlifeCatalog={...shared,...west,...inner,...north,...east,...south};
export type Species=keyof typeof wildlifeCatalog;
function isSpecies(kind:string):kind is Species {return Object.hasOwn(wildlifeCatalog,kind);}
// Finds, hazards and all-day species remain when the watch changes.
export function matchesWildlifeTime(kind:string,period:Period){
  const only=isSpecies(kind)?wildlifeCatalog[kind].period:undefined;
  return !only||only===period;
}
export function wildlifeTimeLabel(kind:Species){
  const period=wildlifeCatalog[kind].period;
  return period==='day'?'白天限定':period==='night'?'夜间限定':'';
}
const kinds=(animals:Partial<typeof wildlifeCatalog>)=>Object.keys(animals) as Species[];
export const wildlifeBySea:Record<string,readonly Species[]>={
  西湾:kinds({...shared,...west}),内湾诸港:kinds({...shared,...inner}),
  北岸峡湾:kinds(north),东部外海:kinds(east),南部群岛:kinds(south),
};
