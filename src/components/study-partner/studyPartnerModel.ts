import { countryLabel, draw, drawCountryBalanced, preferFresh, type WorldCity } from './worldCatalog';

const people = [
  { name: 'Léa', city: 'Lyon', country: 'Fransa', lat: 45.76, lon: 4.84, initials: 'L', color: '#9279f5' },
  { name: 'Sora', city: 'Kyoto', country: 'Japonya', lat: 35.01, lon: 135.77, initials: 'S', color: '#f28e9c' },
  { name: 'Inês', city: 'Porto', country: 'Portekiz', lat: 41.15, lon: -8.61, initials: 'I', color: '#63cbb7' },
  { name: 'Mateo', city: 'Buenos Aires', country: 'Arjantin', lat: -34.60, lon: -58.38, initials: 'M', color: '#78a8f4' },
  { name: 'Nour', city: 'Tunis', country: 'Tunus', lat: 36.81, lon: 10.18, initials: 'N', color: '#e0ad67' },
  { name: 'Freja', city: 'Kopenhag', country: 'Danimarka', lat: 55.68, lon: 12.57, initials: 'F', color: '#77bccd' },
  { name: 'Mina', city: 'Seul', country: 'Güney Kore', lat: 37.57, lon: 126.98, initials: 'M', color: '#df8bb9' },
  { name: 'Amir', city: 'Kuala Lumpur', country: 'Malezya', lat: 3.14, lon: 101.69, initials: 'A', color: '#8bca8b' },
] as const;
export type Partner = {
  name: string; city: string; country: string; lat: number; lon: number; initials: string; color: string;
  cityId?: string; countryCode?: string;
};
export const CITY_HISTORY_KEY = 'nevo-partner-cities-v2';
export const COUNTRY_HISTORY_KEY = 'nevo-partner-countries-v2';
export const NAME_HISTORY_KEY = 'nevo-partner-names-v2';
const namePools: [string[], string[]][] = [
  [['TR', 'AZ'], ['Deniz', 'Elif', 'Ege', 'Asya', 'Ada', 'Ekin', 'Defne', 'Arda', 'Aylin', 'Eylül', 'Duru', 'Kaan']],
  [['FR', 'BE', 'LU', 'MC'], ['Léa', 'Camille', 'Jules', 'Inès', 'Sacha', 'Lina', 'Émile', 'Clara', 'Noé', 'Lou', 'Hugo', 'Nina']],
  [['ES', 'AR', 'MX', 'CO', 'CL', 'PE', 'UY', 'EC', 'BO', 'VE', 'CR', 'PA', 'DO', 'CU', 'GT'], ['Mateo', 'Lucía', 'Sofía', 'Álex', 'Irene', 'Nico', 'Vera', 'Gael', 'Alma', 'Daniela', 'Hugo', 'Valeria']],
  [['PT', 'BR'], ['Inês', 'Rafael', 'Lara', 'Tiago', 'Eva', 'Caio', 'Luísa', 'Davi', 'Maria', 'Tomás', 'Lia', 'Luna']],
  [['JP'], ['Sora', 'Hana', 'Yuki', 'Ren', 'Mio', 'Nagi', 'Akari', 'Haru', 'Rin', 'Aoi', 'Mei', 'Riko']],
  [['KR'], ['Mina', 'Jisoo', 'Hana', 'Jun', 'Yuna', 'Jin', 'Soo', 'Doyun', 'Minseo', 'Haeun', 'Yejin', 'Jiwon']],
  [['DK', 'NO', 'SE', 'FI', 'IS'], ['Freja', 'Alva', 'Signe', 'Linnea', 'Iben', 'Elias', 'Liv', 'Viggo', 'Eira', 'Ida', 'Siv', 'Maja']],
  [['TN', 'EG', 'MA', 'JO', 'LB', 'AE', 'SA', 'QA', 'OM', 'KW', 'DZ', 'IQ'], ['Nour', 'Amir', 'Mariam', 'Zein', 'Lina', 'Hadi', 'Malak', 'Yara', 'Farah', 'Rami', 'Aya', 'Salma']],
  [['IN', 'NP', 'LK', 'BD', 'PK'], ['Mira', 'Diya', 'Ishan', 'Aarav', 'Anya', 'Nila', 'Riya', 'Adi', 'Tara', 'Neel', 'Zara', 'Sara']],
  [['MY', 'ID', 'BN'], ['Amir', 'Ayu', 'Nadia', 'Rani', 'Dian', 'Amin', 'Lina', 'Riz', 'Farah', 'Rina', 'Nisa', 'Dara']],
  [['DE', 'AT', 'CH'], ['Leni', 'Emil', 'Mila', 'Finn', 'Frida', 'Theo', 'Lea', 'Mats', 'Nora', 'Lina', 'Lotta', 'Noah']],
];
// Country-keyed display names for fictional companions, not identity or nationality claims.
// Smaller/unspecified territories receive a neutral alias rather than a mismatched personal name.
const regionalNames: [string, string[]][] = [
  ['IT SM VA', ['Luca','Giulia','Sofia','Matteo','Chiara','Elena','Marta','Andrea','Marco','Francesca','Elisa','Leonardo']],
  ['GB IE US CA AU NZ GG JE IM GI BM FK KY TC VG AI MS SH AG BB BS BZ DM GD GY JM KN LC TT VC', ['Alex','Riley','Maya','Charlie','Sam','Jordan','Avery','Ellis','Casey','Robin','Grace','Jamie']],
  ['NL AW CW SX BQ', ['Noor','Sanne','Finn','Daan','Jules','Liv','Mila','Lotte','Bo','Fleur','Lars','Robin']],
  ['CZ SK', ['Eliška','Adéla','Jakub','Nina','Tereza','Tomáš','Martin','Ema','Lucie','Samuel','Anna','Daniel']],
  ['PL', ['Zofia','Ola','Kasia','Ania','Jakub','Kacper','Maja','Lena','Hania','Michał','Oliwia','Jan']],
  ['HU', ['Réka','Zsófi','Eszter','Dóra','Bence','Ádám','Máté','Janka','Nóra','Levente','Áron','Lili']],
  ['RO MD', ['Andrei','Ioana','Ana','Vlad','Daria','Radu','Mara','Alex','Ilinca','Matei','Violeta','Sorina']],
  ['GR CY', ['Eleni','Nikos','Sofia','Maria','Alexis','Irene','Dimitri','Anna','Petros','Danae','Katerina','Thalia']],
  ['HR BA RS ME SI MK', ['Ana','Luka','Mila','Nikola','Sara','Marko','Ema','Ivana','Lena','Lana','Tara','Nina']],
  ['AL XK', ['Era','Arta','Drita','Elira','Ema','Ardi','Besnik','Luan','Besa','Dren','Diona','Rina']],
  ['BG', ['Mila','Elena','Iva','Kalina','Viktor','Nikolay','Teodora','Vanya','Sofia','Yana','Boris','Ivan']],
  ['RU BY UA', ['Mila','Sasha','Olena','Katya','Sofia','Misha','Irina','Vera','Nadia','Daria','Anna','Liza']],
  ['EE LV LT', ['Marta','Rūta','Milda','Ieva','Aina','Lina','Tomas','Emilija','Laura','Sander','Kaisa','Elza']],
  ['GE', ['Nino','Tamar','Giorgi','Ana','Mariam','Dato','Luka','Elene','Salome','Saba','Natia','Keti']],
  ['AM', ['Ani','Aram','Mariam','Nare','Lilit','Arman','Narek','Sona','Anahit','Gor','Lia','Lusine']],
  ['IR AF', ['Sara','Yasmin','Nika','Roya','Arman','Omid','Mina','Darya','Laleh','Sahar','Dara','Maryam']],
  ['KZ KG UZ TJ TM', ['Amina','Aziza','Dina','Amir','Aida','Timur','Kamila','Alina','Malika','Said','Dana','Sabina']],
  ['IL', ['Noa','Yael','Ari','Lior','Neta','Tamar','Shira','Eden','Tali','Eli','Adi','Maya']],
  ['PS LY SD SS MR SO KM DJ EH YE SY BH', ['Amal','Nour','Salma','Rania','Rami','Hana','Samir','Mariam','Layla','Amir','Amina','Sami']],
  ['CN TW HK MO', ['Lin','Mei','Lan','Wei','Jia','Xinyi','Yun','Chen','Ning','Yan','Ling','Yu']],
  ['MN', ['Nomin','Anu','Bolor','Tuya','Saruul','Naran','Bat','Enkh','Od','Tsolmon','Maral','Anar']],
  ['TH', ['Mali','Dao','Nok','Fah','Kwan','Pim','Ploy','Nam','Aom','Bua','Nan','Fon']],
  ['VN', ['Linh','Minh','An','Trang','Hà','Lan','Anh','Mai','Huy','Ngọc','Thảo','Phương']],
  ['KH LA MM', ['Dara','Vanna','Sophea','Bopha','Kham','Noy','May','Su','Lin','Mya','Mali','Chenda']],
  ['PH', ['Mika','Luna','Gab','Paolo','Mia','Rica','Jules','Ana','Kiko','Isabel','Lia','Nico']],
  ['SG', ['Mei','Aisha','Arjun','Nur','Kai','Jia','Liyana','Wei','Anya','Dinesh','Lin','Amir']],
  ['MV BT', ['Aminath','Ali','Mira','Karma','Pema','Tashi','Sonam','Choki','Aisha','Dema','Lhamo','Mariam']],
  ['ET ER', ['Hana','Sara','Selam','Eden','Mahi','Meron','Dawit','Mikael','Nahom','Rahel','Liya','Samuel']],
  ['KE TZ UG RW BI ZM MW MZ ZW NA BW SZ LS ZA', ['Amani','Zuri','Asha','Neema','Nia','Imani','Nuru','Tari','Zola','Malaika','Tumelo','Lerato']],
  ['NG GH LR SL GM', ['Ada','Ayo','Kofi','Ama','Kwame','Amina','Zainab','Ife','Kojo','Nana','Abena','Fatu']],
  ['SN ML BF NE TD GN GW BJ TG CI CM CF CG CD GA GQ ST CV AO MG MU SC', ['Aïcha','Mariama','Moussa','Nia','Amina','Amadou','Fatou','Awa','Inès','Solange','André','Emile']],
  ['PR DO CU GT HN SV NI PA CR CO EC VE PE BO PY UY GY MX AR CL ES AD', ['Lucía','Sofía','Mateo','Álex','Irene','Nico','Vera','Gael','Alma','Daniela','Hugo','Valeria']],
  ['HT GP MQ GF NC PF RE YT WF MC', ['Camille','Jules','Léa','Sacha','Inès','Lou','Nina','Émile','Lina','Noé','Clara','Hugo']],
  ['FJ WS TO TV KI NR MH FM PW PG SB VU CK NU AS GU MP TK', ['Lani','Mika','Leilani','Moana','Tala','Kai','Lina','Malia','Tasi','Ari','Mele','Nia']],
  ['FO GL AX SJ', ['Freja','Eira','Maja','Ane','Liv','Alva','Nivi','Sanna','Iben','Noor','Sofia','Elin']],
  ['MT', ['Maya','Luca','Mia','Julia','Elena','Matteo','Marta','Lia','Daniel','Sofia','Ella','Emma']],
  ['LI', ['Leni','Mila','Finn','Theo','Lea','Mats','Laura','Lara','Anna','Emil','Lina','Nina']],
];
const globalNames = ['Ari','Sam','Mika','Eli','Nina','Kai','Nora','Maya','Milo','Alex','Luna','Robin','Rio','Lea','Kim','Mira','Rae','Noa','Mia','Zoe','Lio','Sky','Remy','Ava','Ira','Eden','June','Nia','Jules','Sol','Nova','Aya'];
export function createWorldPartner(cities: readonly WorldCity[], recentCities: readonly string[],
  recentCountries: readonly string[], recentNames: readonly string[], random = Math.random): Partner {
  const differentCities = preferFresh(cities, (c) => c.id, recentCities);
  const city = drawCountryBalanced(preferFresh(differentCities, (c) => c.country, recentCountries), random);
  const localNames = namePools.find(([countries]) => countries.includes(city.country))?.[1]
    ?? regionalNames.find(([countries]) => countries.split(' ').includes(city.country))?.[1];
  const pool = localNames ?? globalNames;
  const name = draw(preferFresh(pool, (x) => x, recentNames), random);
  return {
    name, city: city.name, country: countryLabel(city.country), lat: city.lat, lon: city.lon,
    initials: Array.from(name)[0].toLocaleUpperCase('tr'), color: draw(people, random).color, cityId: city.id, countryCode: city.country,
  };
}
export type PartnerSession = { partner: Partner; minutes: number; goal: string; deadline: number | null; pausedMs: number | null };
export const PARTNER_SESSION_KEY = 'nevo-study-partner-v1';

export function pickStudyPartner(previous?: Partner, random = Math.random): Partner {
  const choices = people.filter((person) => person !== previous);
  return choices[Math.min(choices.length - 1, Math.max(0, Math.floor(random() * choices.length)))];
}
export const validMinutes = (value: number) => Number.isInteger(value) && value >= 1 && value <= 180;
export const remainingMs = (session: PartnerSession, now: number) =>
  Math.max(0, session.deadline === null ? session.pausedMs ?? 0 : session.deadline - now);
export const pausePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: null, pausedMs: remainingMs(session, now) });
export const resumePartnerSession = (session: PartnerSession, now: number): PartnerSession =>
  ({ ...session, deadline: now + remainingMs(session, now), pausedMs: null });
export function restorePartnerSession(raw: string | null): PartnerSession | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw);
    const fields = data.partner;
    const validCity = fields && typeof fields.cityId === 'string' && /^[A-Z]{2}$/.test(fields.countryCode)
      && [fields.name, fields.city, fields.country, fields.initials].every((x) => typeof x === 'string' && x.length > 0 && x.length <= 100)
      && Number.isFinite(fields.lat) && Math.abs(fields.lat) <= 90 && Number.isFinite(fields.lon) && Math.abs(fields.lon) <= 180
      && /^#[a-f0-9]{6}$/i.test(fields.color);
    const partner = validCity ? fields as Partner
      : people.find((item) => item.name === fields?.name && item.city === fields?.city);
    const validActive = Number.isFinite(data.deadline) && data.deadline > 0 && data.pausedMs === null;
    const validPaused = data.deadline === null && Number.isFinite(data.pausedMs) &&
      data.pausedMs >= 0 && data.pausedMs <= data.minutes * 60_000;
    if (!partner || !validMinutes(data.minutes) || typeof data.goal !== 'string' || (!validActive && !validPaused)) return null;
    return { partner, goal: data.goal.slice(0, 100), minutes: data.minutes, deadline: data.deadline, pausedMs: data.pausedMs };
  } catch { return null; }
}
