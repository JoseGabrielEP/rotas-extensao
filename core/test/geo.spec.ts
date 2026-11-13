import { FATOR_SINUOSIDADE, haversineM, matrizEstimada } from '../src/geo';

const SANTA_MARIA = { lat: -29.6842, lng: -53.8069 };
const PORTO_ALEGRE = { lat: -30.0346, lng: -51.2177 };

describe('geo', () => {
  it('a diagonal da matriz estimada é zero', () => {
    const m = matrizEstimada([SANTA_MARIA, PORTO_ALEGRE, { lat: -29.6, lng: -53.7 }], 60);
    for (let i = 0; i < 3; i++) {
      expect(m.distM[i][i]).toBe(0);
      expect(m.durS[i][i]).toBe(0);
    }
    expect(m.distM[0][1]).toBeGreaterThan(0);
  });

  it('haversine entre Santa Maria e Porto Alegre fica entre 230 e 260 km', () => {
    const km = haversineM(SANTA_MARIA, PORTO_ALEGRE) / 1000;
    expect(km).toBeGreaterThan(230);
    expect(km).toBeLessThan(260);
  });

  it('o fator de sinuosidade é 1,3 e é aplicado à matriz', () => {
    expect(FATOR_SINUOSIDADE).toBe(1.3);
    const m = matrizEstimada([SANTA_MARIA, PORTO_ALEGRE], 60);
    expect(m.distM[0][1]).toBe(Math.round(haversineM(SANTA_MARIA, PORTO_ALEGRE) * 1.3));
  });
});
