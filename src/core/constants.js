/* Fixed lists: categories, focus areas, equipment, statuses, collections. */

export const CATS=[['hitting','Hitting'],['fielding','Fielding'],['throwing','Throwing'],['pitching','Pitching'],['running','Baserunning & speed'],['strength','Strength & conditioning'],['mobility','Mobility'],['team','Team practice & games']];
export const CATN=Object.fromEntries(CATS);
export const FOCUS=['Head movement','Timing','Front-leg stability','Rolling over','Drifting forward'];
export const EQUIP=['Perfect Swing Trainer','Jr. Hack Attack','Batting cage','Tee','Bat','Glove','Baseballs','Bucket','Cones','Bands'];
export const STAT=[['planned','Planned'],['completed','Completed'],['modified','Modified'],['skipped','Skipped']];
export const VST=[['towatch','To Watch'],['watched','Watched'],['tried','Tried'],['favorite','Favorite']];
export const VSTN=Object.fromEntries(VST);
export const R5=[['1','1'],['2','2'],['3','3'],['4','4'],['5','5']];
export const COLLS=['workouts','drills','videos','goals','journal','meta'];
export const isDone=w=>w.status==='completed'||w.status==='modified';
