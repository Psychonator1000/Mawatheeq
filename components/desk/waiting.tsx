// What the new look shows while something is still coming: the page's own shape (its head, the strip of numbers, the
// white card of the list), quiet and in its own colours (owner, 28 December 2026: «now when loading, the app shows the
// app design loading»).
const times=(n:number)=>Array.from({length:n},(_,i)=><i key={i}/>);

/** One page, waiting. */
export function DeskWaiting({label='جارٍ التحميل…'}:{label?:string}){return <div className="dk-waiting" role="status"><span className="sr-only">{label}</span>
 <div className="dk-w-head" aria-hidden>{times(2)}</div><div className="dk-w-strip" aria-hidden>{times(3)}</div><div className="dk-w-find" aria-hidden>{times(3)}</div><div className="dk-w-card" aria-hidden>{times(12)}</div></div>}

/** The whole screen, waiting: the red bar in its place and the page beside it. */
export function DeskBoot({label}:{label?:string}){return <div className="dk dk-booting" dir="rtl" data-loading=""><div className="dk-bar"><div className="dk-in"><span className="dk-calli" aria-hidden/></div></div><main className="dk-page full"><DeskWaiting label={label}/></main></div>}
