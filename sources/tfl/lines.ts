/**
 * TfL's lines: their ids and names, the lines at London's busier stations, and the owner's usual lines from a journey
 * history (lib/tfl-csv.ts imports, Life log entries with source "tfl"). Pure.
 */
import { stationKey, withoutLondon } from "../_shared/gb-stations/names";

/** TfL line ids, with the name the briefing says. */
export const TFL_LINES: Record<string, string> = {
  bakerloo: "Bakerloo line",
  central: "Central line",
  circle: "Circle line",
  district: "District line",
  "hammersmith-city": "Hammersmith & City line",
  jubilee: "Jubilee line",
  metropolitan: "Metropolitan line",
  northern: "Northern line",
  piccadilly: "Piccadilly line",
  victoria: "Victoria line",
  "waterloo-city": "Waterloo & City line",
  elizabeth: "Elizabeth line",
  dlr: "DLR",
  liberty: "Liberty line",
  lioness: "Lioness line",
  mildmay: "Mildmay line",
  suffragette: "Suffragette line",
  weaver: "Weaver line",
  windrush: "Windrush line",
};

/** The lines at London's busier stations, by the name a TfL journey history uses. */
const TFL_STATIONS = `Oxford Circus=bakerloo central victoria|Bank=central northern waterloo-city dlr|Monument=circle district
|King's Cross St Pancras=circle hammersmith-city metropolitan northern piccadilly victoria
|Liverpool Street=central circle hammersmith-city metropolitan elizabeth weaver|Paddington=bakerloo circle district hammersmith-city elizabeth
|Victoria=circle district victoria|Waterloo=bakerloo jubilee northern waterloo-city|London Bridge=jubilee northern
|Canary Wharf=jubilee elizabeth dlr|Stratford=central jubilee elizabeth dlr mildmay|Westminster=circle district jubilee
|Green Park=jubilee piccadilly victoria|Bond Street=central jubilee elizabeth|Tottenham Court Road=central northern elizabeth
|Leicester Square=northern piccadilly|Piccadilly Circus=bakerloo piccadilly|Holborn=central piccadilly|Euston=northern victoria lioness
|Euston Square=circle hammersmith-city metropolitan|Old Street=northern|Angel=northern|Moorgate=circle hammersmith-city metropolitan northern
|Farringdon=circle hammersmith-city metropolitan elizabeth|Barbican=circle hammersmith-city metropolitan|St Paul's=central|Chancery Lane=central
|Tower Hill=circle district|Embankment=bakerloo circle district northern|Charing Cross=bakerloo northern
|Baker Street=bakerloo circle hammersmith-city jubilee metropolitan|Highbury & Islington=victoria mildmay windrush|Finsbury Park=piccadilly victoria
|Camden Town=northern|Brixton=victoria|Stockwell=northern victoria|Vauxhall=victoria|Clapham Common=northern|Clapham North=northern
|Clapham South=northern|Clapham Junction=mildmay windrush|Shepherd's Bush=central mildmay|Notting Hill Gate=central circle district
|Earl's Court=district piccadilly|South Kensington=circle district piccadilly|Hammersmith=circle district hammersmith-city piccadilly
|Whitechapel=district hammersmith-city elizabeth windrush|Mile End=central district hammersmith-city|Bethnal Green=central weaver
|Canada Water=jubilee windrush|Shoreditch High Street=windrush|Hoxton=windrush|Haggerston=windrush|Dalston Junction=windrush
|Dalston Kingsland=mildmay|Hackney Central=mildmay|Hackney Wick=mildmay|Homerton=mildmay|Canonbury=mildmay windrush|West Hampstead=jubilee mildmay
|Kentish Town=northern|Archway=northern|Highgate=northern|Seven Sisters=victoria weaver|Walthamstow Central=victoria weaver|Tottenham Hale=victoria
|Wimbledon=district|Richmond=district mildmay|Ealing Broadway=central district elizabeth|Acton Town=district piccadilly
|Heathrow Terminals 2 & 3=piccadilly elizabeth|Heathrow Terminal 5=piccadilly elizabeth|Woolwich=elizabeth|Abbey Wood=elizabeth
|Custom House=elizabeth dlr|West Ham=district hammersmith-city jubilee dlr|Canning Town=jubilee dlr|North Greenwich=jubilee
|Elephant & Castle=bakerloo northern|Borough=northern|Southwark=jubilee|Bermondsey=jubilee|Marble Arch=central|Lancaster Gate=central
|Queensway=central|Holland Park=central|White City=central|Wood Lane=circle hammersmith-city|Russell Square=piccadilly|Covent Garden=piccadilly
|Knightsbridge=piccadilly|Hyde Park Corner=piccadilly|Sloane Square=circle district|Gloucester Road=circle district piccadilly
|High Street Kensington=circle district|Edgware Road=bakerloo circle district hammersmith-city|Marylebone=bakerloo|Regent's Park=bakerloo
|Warren Street=northern victoria|Goodge Street=northern|Mornington Crescent=northern|Kennington=northern|Oval=northern|Pimlico=victoria
|St James's Park=circle district|Temple=circle district|Blackfriars=circle district|Mansion House=circle district|Cannon Street=circle district
|Aldgate=circle metropolitan|Aldgate East=district hammersmith-city|Shadwell=dlr windrush|Limehouse=dlr|Cutty Sark=dlr|Lewisham=dlr
|Stratford International=dlr|Wembley Park=jubilee metropolitan|Willesden Green=jubilee|Kilburn=jubilee|Swiss Cottage=jubilee
|Finchley Road=jubilee metropolitan|Golders Green=northern|Hampstead=northern|East Finchley=northern|Morden=northern|Tooting Broadway=northern
|Tooting Bec=northern|Balham=northern|Putney Bridge=district|Fulham Broadway=district|Parsons Green=district|Turnham Green=district piccadilly
|Chiswick Park=district|Gunnersbury=district mildmay|Kew Gardens=district mildmay|Leyton=central|Leytonstone=central|Harrow-on-the-Hill=metropolitan
|Uxbridge=metropolitan piccadilly|Romford=elizabeth liberty|Shenfield=elizabeth|Ilford=elizabeth|Forest Gate=elizabeth|Maryland=elizabeth
|Hayes & Harlington=elizabeth|Southall=elizabeth|West Drayton=elizabeth|Denmark Hill=windrush|Peckham Rye=windrush|Crystal Palace=windrush
|New Cross Gate=windrush|Surrey Quays=windrush|Rotherhithe=windrush|Wapping=windrush|Watford Junction=lioness|Wembley Central=bakerloo lioness
|Harrow & Wealdstone=bakerloo lioness|Queen's Park=bakerloo lioness|Kilburn High Road=lioness|Willesden Junction=bakerloo lioness mildmay
|Gospel Oak=mildmay suffragette|Barking=district hammersmith-city suffragette|Upminster=district liberty|Hackney Downs=weaver|London Fields=weaver
|Cambridge Heath=weaver|Enfield Town=weaver|Chingford=weaver|Camden Road=mildmay|Hampstead Heath=mildmay|Brondesbury=mildmay`;

let tflStations: Map<string, string[]> | null = null;

function tflTable(): Map<string, string[]> {
  if (!tflStations) {
    const map = new Map<string, string[]>();
    for (const part of TFL_STATIONS.split("|")) {
      const [name, lines] = part.split("=");
      if (name && lines) map.set(withoutLondon(stationKey(name)), lines.trim().split(/\s+/));
    }
    tflStations = map;
  }
  return tflStations;
}

/** The TfL lines at a station from a journey history ("Kings Cross St. Pancras", "Bank"). Empty when it isn't in the table. */
export function linesAt(name: string): string[] {
  const map = tflTable();
  const look = (s: string) => map.get(withoutLondon(stationKey(s.replace(/\b(?:underground|tube|dlr|overground|elizabeth line)\b/gi, " ")))) ?? null;
  // "Hammersmith (District & Piccadilly)", then "Bank / Monument" as its first station.
  return look(name) ?? look(name.replace(/\([^)]*\)/g, " ")) ?? look(name.split("/")[0]) ?? [];
}

/**
 * The lines someone travels most, from their journey history's titles
 * ("Highbury & Islington → Old Street", lib/tfl-csv.ts): a journey counts for
 * the lines both ends share, or (when they share none, so there was a change)
 * half for each line at either end. Buses don't count. At most `max` lines,
 * each used at least twice, busiest first.
 */
export function busiestLines(titles: string[], max = 3): string[] {
  const score = new Map<string, number>();
  const add = (ids: string[], by: number) => ids.forEach((id) => score.set(id, (score.get(id) ?? 0) + by));
  for (const title of titles) {
    if (/^Bus\b/i.test(title)) continue;
    const ends = title.split(" → ").map((p) => p.replace(/^(?:From|To) /, ""));
    const lines = ends.map(linesAt).filter((l) => l.length);
    if (!lines.length) continue;
    if (lines.length === 1) {
      add(lines[0], 1 / lines[0].length);
      continue;
    }
    const shared = lines[0].filter((l) => lines[1].includes(l));
    if (shared.length) add(shared, 1);
    else add([...new Set([...lines[0], ...lines[1]])], 0.5);
  }
  return [...score]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, max)
    .map(([id]) => id);
}
