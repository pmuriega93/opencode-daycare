"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { IconChevronLeft, IconChevronRight } from "@/components/ui/Icons";

/**
 * Pokédex mínima e interactiva.
 *
 * Pide el Pokémon a PokeAPI (`/pokemon/:id`), lo muestra en pantalla y permite
 * navegar con Anterior/Siguiente (acotado al total del dex) o volver atrás con
 * el historial del browser. Es un Client Component: el fetch corre en el
 * browser y PokeAPI manda `Access-Control-Allow-Origin: *`.
 */

const POKEAPI_BASE = "https://pokeapi.co/api/v2";
// Total del dex nacional si la llamada de conteo falla (Gen 9).
const MAX_ID_FALLBACK = 1025;

type PokemonApiResponse = {
  id: number;
  name: string;
  height: number; // decímetros
  weight: number; // hectogramos
  types: { slot: number; type: { name: string } }[];
  sprites: {
    front_default: string | null;
    other?: {
      "official-artwork"?: { front_default: string | null };
    };
  };
};

type Status = "loading" | "success" | "error";

type TypeMeta = { label: string; background: string; text: string };

const FALLBACK_TYPE: TypeMeta = {
  label: "Desconocido",
  background: "#EFE8DE",
  text: "#6E6359",
};

// Etiquetas en español + pastel por tipo (los nombres de la API son los que
// llegan en `pokemon.types[].type.name`).
const TYPE_META: Record<string, TypeMeta> = {
  normal: { label: "Normal", background: "#EAE5D9", text: "#6B6455" },
  fire: { label: "Fuego", background: "#FBE0D2", text: "#B4482A" },
  water: { label: "Agua", background: "#D9E4FA", text: "#3557A6" },
  electric: { label: "Eléctrico", background: "#FBF0C7", text: "#8A6D0B" },
  grass: { label: "Planta", background: "#DCF0D2", text: "#3E7A2A" },
  ice: { label: "Hielo", background: "#D9F1F1", text: "#2C7676" },
  fighting: { label: "Lucha", background: "#F6D6D3", text: "#8E2A22" },
  poison: { label: "Veneno", background: "#EBD9EB", text: "#7A2C7A" },
  ground: { label: "Tierra", background: "#F4E9CC", text: "#856A22" },
  flying: { label: "Volador", background: "#E6DFFA", text: "#5A46A8" },
  psychic: { label: "Psíquico", background: "#FBD9E3", text: "#A32B4F" },
  bug: { label: "Bicho", background: "#EAEDCF", text: "#6D7614" },
  rock: { label: "Roca", background: "#EEE7CF", text: "#7B6A21" },
  ghost: { label: "Fantasma", background: "#E2DCEB", text: "#453467" },
  dragon: { label: "Dragón", background: "#E0D6FB", text: "#4B21A6" },
  dark: { label: "Siniestro", background: "#E5DCD7", text: "#4A3A2F" },
  steel: { label: "Acero", background: "#E7E7EE", text: "#55556B" },
  fairy: { label: "Hada", background: "#FBDFE6", text: "#A64A60" },
};

const measureFormat = new Intl.NumberFormat("es-AR", {
  maximumFractionDigits: 1,
});

function formatName(name: string) {
  return name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

type PokemonBrowserProps = {
  /** Id inicial del Pokémon (default: 1, Bulbasaur). */
  initialPokemonId?: number;
};

export function PokemonBrowser({ initialPokemonId = 1 }: PokemonBrowserProps) {
  const router = useRouter();
  const [pokemonId, setPokemonId] = useState(initialPokemonId);
  const [maxId, setMaxId] = useState(MAX_ID_FALLBACK);
  const [pokemon, setPokemon] = useState<PokemonApiResponse | null>(null);
  const [status, setStatus] = useState<Status>("loading");
  // Cambiar el attempt vuelve a disparar el efecto de fetch (botón Reintentar).
  const [attempt, setAttempt] = useState(0);

  // Total del dex: no es bloqueante, si falla seguimos con el fallback.
  useEffect(() => {
    const controller = new AbortController();

    fetch(`${POKEAPI_BASE}/pokemon-species?limit=1`, {
      signal: controller.signal,
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(res.status)))
      .then((data: { count?: number }) => {
        if (typeof data.count === "number" && data.count > 0) {
          setMaxId(data.count);
        }
      })
      .catch(() => {
        // Sin conteo: se mantiene MAX_ID_FALLBACK.
      });

    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    fetch(`${POKEAPI_BASE}/pokemon/${pokemonId}`, {
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.ok) throw new Error(`PokeAPI respondió ${res.status}`);
        return res.json() as Promise<PokemonApiResponse>;
      })
      .then((data) => {
        if (!active) return;
        setPokemon(data);
        setStatus("success");
      })
      .catch(() => {
        if (!active || controller.signal.aborted) return;
        setPokemon(null);
        setStatus("error");
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [pokemonId, attempt]);

  function goTo(id: number) {
    const nextId = Math.min(Math.max(id, 1), maxId);
    if (nextId === pokemonId) return;
    setStatus("loading");
    setPokemonId(nextId);
  }

  function retry() {
    setStatus("loading");
    setAttempt((value) => value + 1);
  }

  function goBack() {
    // Si no hay historial previo (montado como pantalla inicial), va al home.
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  }

  const busy = status === "loading";

  return (
    <Card className="w-full max-w-[420px]">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-extrabold tracking-[0.9px] text-muted">
          POKÉDEX
        </span>
        <Button
          variant="ghost"
          onClick={goBack}
          className="!px-2 !py-1.5 !text-[13px]"
        >
          <IconChevronLeft size={16} />
          Volver
        </Button>
      </div>

      <div className="mt-1" aria-live="polite" aria-busy={busy}>
        {status === "loading" && <LoadingState />}
        {status === "error" && <ErrorState onRetry={retry} />}
        {status === "success" && pokemon && <PokemonDetails pokemon={pokemon} />}
      </div>

      <div className="mt-5 flex items-center justify-between gap-2.5 border-t border-line-soft pt-4">
        <Button
          variant="ghost"
          disabled={busy || pokemonId <= 1}
          onClick={() => goTo(pokemonId - 1)}
          className="!border !border-line !bg-surface !text-text"
        >
          <IconChevronLeft size={17} />
          Anterior
        </Button>

        <span className="text-[12.5px] font-bold text-muted-2">
          {pokemonId} / {maxId}
        </span>

        <Button
          disabled={busy || pokemonId >= maxId}
          onClick={() => goTo(pokemonId + 1)}
        >
          Siguiente
          <IconChevronRight size={17} />
        </Button>
      </div>
    </Card>
  );
}

function LoadingState() {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-3">
      <span
        aria-hidden="true"
        className="h-9 w-9 animate-spin rounded-full border-[3px] border-line border-t-accent"
      />
      <p className="text-[13.5px] text-muted">Buscando en la Pokédex…</p>
    </div>
  );
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center gap-2.5 px-4 text-center">
      <p className="text-[15px] font-extrabold text-text-2">
        No pudimos cargar el Pokémon
      </p>
      <p className="max-w-[280px] text-[13.5px] leading-relaxed text-muted">
        Revisá tu conexión y volvé a intentarlo.
      </p>
      <Button onClick={onRetry} className="mt-1">
        Reintentar
      </Button>
    </div>
  );
}

function PokemonDetails({ pokemon }: { pokemon: PokemonApiResponse }) {
  const artwork =
    pokemon.sprites.other?.["official-artwork"]?.front_default ??
    pokemon.sprites.front_default;
  const displayName = formatName(pokemon.name);
  const types = [...pokemon.types].sort((a, b) => a.slot - b.slot);

  return (
    <div className="flex flex-col items-center">
      <div className="mt-2 grid h-[190px] w-[190px] place-items-center rounded-full bg-canvas-soft">
        {artwork ? (
          // PokeAPI sirve las imágenes desde raw.githubusercontent.com; con
          // <img> evitamos sumar `images.remotePatterns` a next.config.ts.
          <img
            src={artwork}
            alt={`Ilustración de ${displayName}`}
            width={170}
            height={170}
            className="h-[170px] w-[170px] object-contain drop-shadow-[0_12px_14px_rgba(120,90,60,.22)]"
          />
        ) : (
          <span className="text-[13px] text-muted-2">Sin imagen</span>
        )}
      </div>

      <p className="mt-3 text-[12px] font-extrabold tracking-[0.9px] text-muted-2">
        N.º {String(pokemon.id).padStart(4, "0")}
      </p>
      <h2 className="font-fredoka text-[27px] leading-tight text-text">
        {displayName}
      </h2>

      <ul className="mt-2.5 flex flex-wrap justify-center gap-2">
        {types.map(({ type }) => {
          const meta = TYPE_META[type.name] ?? FALLBACK_TYPE;
          return (
            <li
              key={type.name}
              className="rounded-full px-3 py-[5px] text-[12px] font-extrabold tracking-[0.4px]"
              style={{ backgroundColor: meta.background, color: meta.text }}
            >
              {meta.label}
            </li>
          );
        })}
      </ul>

      <dl className="mt-4 grid w-full grid-cols-2 gap-2.5">
        <div className="rounded-[14px] bg-canvas-soft px-3 py-2.5 text-center">
          <dt className="text-[11.5px] font-bold tracking-[0.6px] text-muted-2 uppercase">
            Altura
          </dt>
          <dd className="mt-0.5 text-[15px] font-extrabold text-text">
            {measureFormat.format(pokemon.height / 10)} m
          </dd>
        </div>
        <div className="rounded-[14px] bg-canvas-soft px-3 py-2.5 text-center">
          <dt className="text-[11.5px] font-bold tracking-[0.6px] text-muted-2 uppercase">
            Peso
          </dt>
          <dd className="mt-0.5 text-[15px] font-extrabold text-text">
            {measureFormat.format(pokemon.weight / 10)} kg
          </dd>
        </div>
      </dl>
    </div>
  );
}
