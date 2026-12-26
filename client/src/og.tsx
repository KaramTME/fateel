import { Logo, useEdge } from './ui';
import { World } from './world';

/** Development only: the picture used for link previews (/?og at 1200x630). The app icon comes from art/ui/appicon.py. */
export default function Og() {
  return <div className="og"><World /><div className="og-text" ref={useEdge('right')}><Logo size={4} /><b>أجب قبل أن ينفجر!</b></div></div>;
}
