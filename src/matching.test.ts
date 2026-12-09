import { describe, expect, it } from "vitest";
import { compareAddress, findDuplicatePairs, findMatch, matchPlaces, nameSimilarity, parseAddress, type PlaceRef } from "./matching";

// Datos de PRUEBA (no son locales reales). 0.0001° de latitud ≈ 11 m.
const at = (name: string, dLat: number, extra: Partial<PlaceRef> = {}): PlaceRef => ({ name, lat: 41.15 + dLat, lng: 1.1, ...extra });

describe("identificadores inequívocos", () => {
  it("mismo Google Place ID → mismo local aunque el nombre cambie y estén lejos", () => {
    expect(matchPlaces(at("La Cosa", 0, { googlePlaceId: "P1" }), at("Pizzería Cosa Nostra", 0.003, { googlePlaceId: "P1" })).verdict).toBe("same");
  });
  it("Place ID distinto → locales distintos aunque se llamen igual y estén pegados", () => {
    const r = matchPlaces(at("La Cosa", 0, { googlePlaceId: "P1", address: "Carrer Major 3" }), at("La Cosa", 0.00005, { googlePlaceId: "P2", address: "Carrer Major 3" }));
    expect(r.verdict).toBe("different");
  });
  it("si solo uno tiene Place ID se decide por nombre, dirección y distancia", () => {
    expect(matchPlaces(at("La Cosa", 0, { googlePlaceId: "P1" }), at("Otro local", 0.0001)).verdict).toBe("different");
  });
});

describe("la proximidad por sí sola nunca fusiona", () => {
  it("restaurantes próximos con nombres diferentes (5 m): distintos", () => {
    expect(matchPlaces(at("Bar Pepe", 0), at("Sushi Tokio", 0.00005)).verdict).toBe("different");
    expect(matchPlaces(at("Trattoria Roma", 0), at("Casa Manolo", 0.0001, { address: "Carrer Major 3" })).verdict).toBe("different");
  });
  it("misma dirección pero nombres distintos (dos locales en el mismo edificio): distintos", () => {
    const r = matchPlaces(at("Bar Pepe", 0, { address: "Carrer Major 3" }), at("Sushi Tokio", 0.00003, { address: "Carrer Major, 3, 43201 Reus" }));
    expect(r.verdict).toBe("different");
  });
  it("«Pizzeria Roma» y «Roma Sushi» pegados: no se fusionan (nombre solo parcialmente igual)", () => {
    expect(matchPlaces(at("Pizzeria Roma", 0), at("Roma Sushi", 0.00005)).verdict).not.toBe("same");
  });
  it("find: el vecino más cercano de otro nombre no se elige", () => {
    expect(findMatch(at("Bar Pepe", 0), [at("Sushi Tokio", 0.00005)])).toEqual({});
  });
});

describe("nombres similares", () => {
  it("nombre parecido pero direcciones distintas: distintos", () => {
    const r = matchPlaces(at("Casa Pepe", 0, { address: "Carrer Major 3" }), at("Casa Pepe 2", 0.0004, { address: "Carrer Nou 10" }));
    expect(r.verdict).toBe("different");
  });
  it("nombre parecido y sin más datos: duda → se conservan separados", () => {
    const r = matchPlaces(at("Casa Pepe Gluten Free", 0), at("Casa Pepe", 0.0003));
    expect(r.verdict).toBe("possible");
  });
  it("similitud ignora artículos, acentos y «restaurante»", () => {
    expect(nameSimilarity("Restaurante L'Espurna de Reus", "espurna reus")).toBe(1);
    expect(nameSimilarity("Café Món", "cafe mon")).toBe(1);
  });
});

describe("cadenas con varias sucursales", () => {
  it("misma cadena, calles distintas (200 m): distintas", () => {
    expect(matchPlaces(at("Foster's Hollywood", 0, { address: "Carrer Major 3" }), at("Foster's Hollywood", 0.0018, { address: "Avinguda Prat 20" })).verdict).toBe("different");
  });
  it("misma cadena, misma calle y distinto número (60 m): distintas", () => {
    expect(matchPlaces(at("Tagliatella", 0, { address: "Carrer Major 3" }), at("Tagliatella", 0.0005, { address: "Carrer Major 41" })).verdict).toBe("different");
  });
  it("misma cadena, 90 m, sin direcciones: duda, NO se fusionan", () => {
    const r = matchPlaces(at("Tagliatella", 0), at("Tagliatella", 0.0008));
    expect(r.verdict).toBe("possible");
  });
  it("find con dos sucursales idénticas cerca: ninguna se elige como «same»", () => {
    const m = findMatch(at("Tagliatella", 0), [at("Tagliatella", 0.0001), at("Tagliatella", 0.0002)]);
    expect(m.same).toBeUndefined();
    expect(m.possible).toBeDefined();
  });
});

describe("duplicados reales", () => {
  it("mismo nombre exacto y misma dirección (formatos distintos de Google y OSM)", () => {
    const osm = at("La Cosa Nostra", 0, { address: "Carrer de l'Horta 5" });
    const g = at("La Cosa Nostra", 0.0002, { address: "Carrer de l'Horta, 5, 43470 la Selva del Camp, Tarragona" });
    expect(matchPlaces(g, osm).verdict).toBe("same");
  });
  it("variante de nombre con misma dirección: mismo local", () => {
    const osm = at("La Cosa", 0, { address: "Carrer de l'Horta 5" });
    const g = at("RESTAURANT-PIZZERIA LA COSA NOSTRA", 0.0003, { address: "Carrer de l'Horta, 5, 43470 la Selva del Camp" });
    expect(matchPlaces(g, osm).verdict).toBe("same");
  });
  it("mismo nombre exacto a 15 m y sin dirección: mismo local (caso típico OSM vs Google)", () => {
    expect(matchPlaces(at("Forn Sant Pere", 0), at("Forn Sant Pere", 0.00013)).verdict).toBe("same");
  });
  it("mismo nombre pero a 100 m y sin dirección: duda", () => {
    expect(matchPlaces(at("Forn Sant Pere", 0), at("Forn Sant Pere", 0.0009)).verdict).toBe("possible");
  });
  it("fuera de 120 m nunca", () => {
    expect(matchPlaces(at("Forn Sant Pere", 0), at("Forn Sant Pere", 0.0012)).verdict).toBe("different");
  });
  it("find devuelve «same» solo si es único e inequívoco", () => {
    const k = [at("Forn Sant Pere", 0.0001, { id: "k1" }), at("Bar Pepe", 0.00005, { id: "k2" })];
    expect(findMatch(at("Forn Sant Pere", 0), k).same?.id).toBe("k1");
  });
});

describe("direcciones", () => {
  it("parsea formatos de OSM y de Google", () => {
    expect(parseAddress("Carrer Major 3")).toEqual({ street: ["major"], number: "3" });
    expect(parseAddress("Carrer Major, 3, 43201 Reus")).toEqual({ street: ["major"], number: "3" });
    expect(parseAddress("")).toBeNull();
  });
  it("compara con prudencia", () => {
    expect(compareAddress("Carrer Major 3", "Calle Major, 3")).toBe("same");
    expect(compareAddress("Carrer Major 3", "Carrer Major 5")).toBe("different");
    expect(compareAddress("Carrer Major", "Carrer Major 5")).toBe("unknown");
    expect(compareAddress(undefined, "Carrer Major 5")).toBe("unknown");
  });
});

describe("parejas para moderación", () => {
  it("avisa de dudas y duplicados, ignora lo distinto", () => {
    const list = [at("Forn Sant Pere", 0, { id: "a" }), at("Forn Sant Pere", 0.0001, { id: "b" }), at("Sushi Tokio", 0.0001, { id: "c" })];
    const pairs = findDuplicatePairs(list);
    expect(pairs.map(p => `${p.a.id}-${p.b.id}`)).toEqual(["a-b"]);
  });

  it("una calle cuyo nombre es una palabra «vacía» (Carrer Gran) también distingue direcciones", () => {
    expect(compareAddress("Carrer Gran 90, Barcelona", "Carrer Major 3, Barcelona")).toBe("different");
    expect(compareAddress("Carrer Gran 90", "Carrer Gran 90")).toBe("same");
  });
});
