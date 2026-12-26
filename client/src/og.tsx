import { Logo } from './ui';
import { Pix } from './stage/sprite';
import { World } from './world';

/** Dev only: the picture used for link previews and the app icon (/?og, /?icon). */
export default function Og({ icon }: { icon?: boolean }) {
  if (icon) return <div className="og-icon"><Pix anim="wick/uneasy" scale={4} play={false} /></div>;
  return <div className="og"><World /><div className="og-text"><Logo size={4} /><b>أجب قبل أن ينفجر وهّاج</b></div></div>;
}
