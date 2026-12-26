import type { JSX } from 'preact';
import { emojiUrl } from '../content/pictures';
import type { BackgroundId, Scene, SceneItem } from '../content/story-scenes';

/** Picture-book illustration of a story page: a drawn setting with OpenMoji pictures placed in it. */
export function StoryScene({ scene }: { scene: Scene }) {
  const Background = BACKGROUNDS[scene.bg];
  return (
    <svg class="story-scene" viewBox="0 0 160 100" aria-hidden="true" data-bg={scene.bg}>
      <Background />
      {scene.items.map((item, index) => <ScenePicture key={index} item={item} />)}
    </svg>
  );
}

/** OpenMoji pictures leave a margin around the drawing: enlarge the box so `size` is the visible width. */
const MARGIN_SCALE = 1.25;

function ScenePicture({ item: { emoji, x, y, size, flip, rotate } }: { item: SceneItem }) {
  const box = size * MARGIN_SCALE;
  const centreY = y - size / 2;
  const transforms = [
    rotate ? `rotate(${rotate} ${x} ${centreY})` : '',
    flip ? `translate(${2 * x} 0) scale(-1 1)` : ''
  ].filter(Boolean);
  return (
    <image href={emojiUrl(emoji)} x={x - box / 2} y={centreY - box / 2} width={box} height={box}
      transform={transforms.length ? transforms.join(' ') : undefined} />
  );
}

const paint = (token: string) => `var(--bn-scene-${token})`;

const Fill = ({ tone }: { tone: string }) => <rect width="160" height="100" fill={paint(tone)} />;
const Band = ({ y, tone }: { y: number; tone: string }) => <rect y={y} width="160" height={100 - y} fill={paint(tone)} />;
const Sun = ({ x, y, r = 8 }: { x: number; y: number; r?: number }) => <circle cx={x} cy={y} r={r} fill={paint('sun')} />;
const Slope = ({ d, tone }: { d: string; tone: string }) => <path d={`${d} V100 H0Z`} fill={paint(tone)} />;

function Cloud({ x, y }: { x: number; y: number }) {
  return (
    <g fill={paint('cloud')}>
      <ellipse cx={x} cy={y} rx="11" ry="4" />
      <circle cx={x - 4} cy={y - 3} r="5" />
      <circle cx={x + 4} cy={y - 4} r="6" />
    </g>
  );
}

const Hills = ({ tone = 'hill' }: { tone?: string }) => <Slope d="M0 64 Q30 48 62 60 T124 56 T160 54" tone={tone} />;

function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <g>
      <rect x={x - 1.5} y={y - r * 1.6} width="3" height={r * 1.6} fill={paint('wood-dark')} />
      <circle cx={x} cy={y - r * 1.6} r={r} fill={paint('leaf')} />
    </g>
  );
}

const Bush = ({ x, y }: { x: number; y: number }) => <ellipse cx={x} cy={y} rx="12" ry="7" fill={paint('leaf')} />;

function Fence({ y, height = 14 }: { y: number; height?: number }) {
  return (
    <g fill={paint('wood')}>
      <rect y={y - height * 0.8} width="160" height="2" />
      <rect y={y - height * 0.4} width="160" height="2" />
      {Array.from({ length: 17 }, (_, index) => <rect key={index} x={index * 10 - 1} y={y - height} width="3" height={height} rx="1" />)}
    </g>
  );
}

function Waves({ y }: { y: number }) {
  return <path d={`M0 ${y}${' q5 -2.5 10 0 t10 0'.repeat(8)}`} fill="none" stroke={paint('foam')} stroke-width="1.2" stroke-linecap="round" />;
}

function Flowers({ y }: { y: number }) {
  return (
    <g fill={paint('flower')}>
      {[8, 30, 58, 102, 126, 152].map(x => <circle key={x} cx={x} cy={y + (x % 3)} r="1.6" />)}
    </g>
  );
}

function Window({ x, y, w, h, tone = 'window' }: { x: number; y: number; w: number; h: number; tone?: string }) {
  return (
    <g>
      <rect x={x - 2} y={y - 2} width={w + 4} height={h + 4} rx="2" fill={paint('wood')} />
      <rect x={x} y={y} width={w} height={h} fill={paint(tone)} />
      <rect x={x + w / 2 - 1} y={y} width="2" height={h} fill={paint('wood')} />
      <rect x={x} y={y + h / 2 - 1} width={w} height="2" fill={paint('wood')} />
    </g>
  );
}

function Table({ x, width, top, floor = 92 }: { x: number; width: number; top: number; floor?: number }) {
  return (
    <g>
      <rect x={x + 4} y={top} width="3" height={floor - top} fill={paint('wood-dark')} />
      <rect x={x + width - 7} y={top} width="3" height={floor - top} fill={paint('wood-dark')} />
      <rect x={x} y={top} width={width} height="4" rx="1" fill={paint('wood')} />
    </g>
  );
}

function House({ x, width, height, tone }: { x: number; width: number; height: number; tone: string }) {
  const top = 66 - height;
  return (
    <g>
      <polygon points={`${x - 2},${top} ${x + width / 2},${top - 12} ${x + width + 2},${top}`} fill={paint('roof')} />
      <rect x={x} y={top} width={width} height={height} fill={paint(tone)} />
      <rect x={x + width / 2 - 5} y={top + 6} width="10" height="8" fill={paint('window')} />
      <rect x={x + width / 2 - 4} y={66 - 12} width="8" height="12" fill={paint('wood')} />
    </g>
  );
}

function Stall({ x, width, top, counter }: { x: number; width: number; top: number; counter: number }) {
  const stripe = width / 6;
  return (
    <g>
      <rect x={x} y={top} width="3" height={86 - top} fill={paint('wood-dark')} />
      <rect x={x + width - 3} y={top} width="3" height={86 - top} fill={paint('wood-dark')} />
      {Array.from({ length: 6 }, (_, index) => (
        <rect key={index} x={x + index * stripe} y={top} width={stripe} height="10" fill={paint(index % 2 ? 'awning-alt' : 'awning')} />
      ))}
      <rect x={x - 2} y={counter} width={width + 4} height="4" rx="1" fill={paint('wood')} />
      <rect x={x} y={counter + 4} width={width} height={86 - counter - 4} fill={paint('wood-dark')} />
    </g>
  );
}

function Stars() {
  const stars = [[12, 10], [34, 22], [58, 8], [76, 30], [98, 14], [120, 26], [140, 8], [152, 34], [22, 40], [64, 46], [132, 50]];
  return <g fill={paint('star')}>{stars.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={x % 3 ? 0.8 : 1.2} />)}</g>;
}

function DaySky({ sun }: { sun: [number, number] }) {
  const clouds = sun[0] > 80 ? [34, 96] : [70, 124];
  return (
    <>
      <Fill tone="sky" />
      <Sun x={sun[0]} y={sun[1]} />
      <Cloud x={clouds[0]} y={18} />
      <Cloud x={clouds[1]} y={12} />
    </>
  );
}

const BACKGROUNDS: Record<BackgroundId, () => JSX.Element> = {
  garden: () => (
    <>
      <DaySky sun={[138, 16]} />
      <Hills />
      <Fence y={70} />
      <Band y={70} tone="grass" />
      <Bush x={6} y={70} />
      <Bush x={156} y={70} />
      <Flowers y={76} />
    </>
  ),
  park: () => (
    <>
      <DaySky sun={[20, 16]} />
      <Hills />
      <Tree x={18} y={68} r={8} />
      <Tree x={146} y={66} r={9} />
      <Band y={70} tone="grass" />
      <path d="M72 70 H88 L124 100 H36Z" fill={paint('path')} />
    </>
  ),
  farm: () => (
    <>
      <DaySky sun={[140, 14]} />
      <Hills />
      <Fence y={70} />
      <polygon points="4,46 25,30 46,46" fill={paint('roof')} />
      <rect x="8" y="46" width="34" height="24" fill={paint('barn')} />
      <rect x="19" y="54" width="12" height="16" fill={paint('wood-dark')} />
      <Band y={70} tone="grass" />
    </>
  ),
  field: () => (
    <>
      <DaySky sun={[26, 16]} />
      <Hills />
      <Slope d="M0 74 Q50 58 100 68 T160 64" tone="wheat" />
      <Slope d="M0 84 Q60 74 160 82" tone="grass" />
    </>
  ),
  beach: () => (
    <>
      <DaySky sun={[136, 14]} />
      <Band y={46} tone="sea" />
      <Waves y={52} />
      <Waves y={60} />
      <Slope d="M0 68 Q40 62 80 66 T160 64" tone="sand" />
    </>
  ),
  river: () => (
    <>
      <DaySky sun={[140, 14]} />
      <Hills />
      <Band y={60} tone="sea" />
      <Waves y={66} />
      <Waves y={74} />
      <Slope d="M0 80 Q40 76 80 80 T160 78" tone="grass" />
    </>
  ),
  desert: () => (
    <>
      <Fill tone="sky-warm" />
      <Sun x={128} y={20} r={11} />
      <Slope d="M0 66 Q40 50 80 62 T160 56" tone="dune" />
      <Slope d="M0 78 Q50 66 100 76 T160 72" tone="sand" />
    </>
  ),
  street: () => (
    <>
      <DaySky sun={[146, 12]} />
      <House x={4} width={40} height={34} tone="wall" />
      <House x={56} width={34} height={26} tone="wall-alt" />
      <House x={110} width={44} height={38} tone="wall" />
      <Band y={66} tone="pavement" />
      <rect y="66" width="160" height="2" fill={paint('road')} />
    </>
  ),
  market: () => (
    <>
      <DaySky sun={[150, 10]} />
      <Band y={72} tone="pavement" />
      <Stall x={6} width={60} top={34} counter={70} />
      <Stall x={86} width={70} top={24} counter={68} />
    </>
  ),
  kitchen: () => (
    <>
      <Fill tone="wall" />
      <rect y="36" width="160" height="24" fill={paint('tile')} />
      <Window x={14} y={10} w={34} h={26} />
      <Band y={78} tone="floor" />
      <Table x={86} width={70} top={70} />
    </>
  ),
  room: () => (
    <>
      <Fill tone="wall-alt" />
      <Window x={14} y={12} w={32} h={28} />
      <Band y={78} tone="floor" />
      <ellipse cx="70" cy="92" rx="46" ry="6" fill={paint('rug')} />
      <Table x={90} width={62} top={74} floor={90} />
    </>
  ),
  bedroom: () => (
    <>
      <Fill tone="wall-bed" />
      <Window x={14} y={12} w={30} h={28} tone="sky-night" />
      <Band y={80} tone="floor" />
      <ellipse cx="96" cy="94" rx="44" ry="5" fill={paint('rug')} />
    </>
  ),
  classroom: () => (
    <>
      <Fill tone="wall" />
      <rect x="12" y="8" width="82" height="44" rx="2" fill={paint('wood')} />
      <rect x="15" y="11" width="76" height="38" fill={paint('board')} />
      <circle cx="130" cy="22" r="8" fill={paint('cloud')} stroke={paint('wood')} stroke-width="1.5" />
      <Band y={78} tone="floor" />
      <Table x={88} width={64} top={74} />
    </>
  ),
  zoo: () => (
    <>
      <DaySky sun={[20, 16]} />
      <Hills />
      <Tree x={150} y={58} r={8} />
      <Fence y={70} height={24} />
      <Band y={70} tone="grass" />
      <Slope d="M0 92 Q80 84 160 90" tone="path" />
    </>
  ),
  night: () => (
    <>
      <Fill tone="sky-night" />
      <Stars />
      <Hills tone="night-hill" />
      <Band y={74} tone="night-grass" />
    </>
  ),
  sky: () => (
    <>
      <DaySky sun={[132, 20]} />
      <Cloud x={70} y={44} />
      <Cloud x={140} y={58} />
      <Slope d="M0 90 Q40 82 80 88 T160 86" tone="hill" />
    </>
  )
};
