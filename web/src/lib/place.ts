/**
 * Local da compra: o texto que o atalho do iPhone manda, com uma informação por linha
 * (rua e número, bairro, cidade). O CEP e o país são tirados pela API.
 */
const linesOf = (place: string) => place.split('\n').map(line => line.trim()).filter(Boolean);

/** Rua e número em destaque; o resto numa linha só */
export function placeParts(place: string) {
  const [address = '', ...rest] = linesOf(place);
  return { address, area: rest.join(', ') };
}

/** Bairro, para caber na linha da compra; sem ele, a rua */
export function shortPlace(place: string) {
  const [address = '', neighborhood] = linesOf(place);
  return neighborhood ?? address;
}

/** No iPhone abre o app Mapas; no computador, a página do Mapas da Apple */
export const mapUrl = (place: string) => `https://maps.apple.com/?q=${encodeURIComponent(linesOf(place).join(', '))}`;
