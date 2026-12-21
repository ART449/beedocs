---
titulo: Laboratorio
icono: 🧪
categoria: guia
estado: activa
---

# Laboratorio

Aquí se prueba todo lo que construyes. Cada herramienta se registra una vez y luego se corre o se prueba con un clic desde **🧪 Laboratorio**. Cada corrida sale en la Terminal y deja recibo.

## Cómo agregar una herramienta

1. Crea una carpeta en `datos/herramientas/<id>` (el id en minúsculas y con guiones, por ejemplo `pit-stop`).
2. Pon adentro un `herramienta.json` como este:

```json
{
  "nombre": "Pit Stop",
  "descripcion": "Releva al agente cansado por uno nuevo.",
  "icono": "🛠",
  "comando": "python3 pits.py probe",
  "comando_windows": "python pits.py probe",
  "probar": "python3 pits.py --probar",
  "cwd": "herramienta",
  "pagina": "pit-stop"
}
```

3. Abre 🧪 Laboratorio: ya sale. También puedes registrarla desde ahí con **＋ Registrar herramienta**.

## Campos

| Campo | Qué es |
|---|---|
| nombre | Cómo se ve en el laboratorio (obligatorio) |
| comando | Lo que corre ▶ Correr (obligatorio) |
| probar | Lo que corre ✓ Probar (opcional) |
| comando_windows / probar_windows | Versión para Windows, si cambia |
| cwd | Dónde corre: `raiz` (BeeDocs), `datos`, `herramienta` (su carpeta) o una ruta completa |
| pagina | Slug de la página con su manual |
| etiquetas | Lista de palabras para encontrarla |

En el comando puedes usar `{raiz}`, `{datos}` y `{herramienta}`.

## Reglas

- Correr herramientas necesita la terminal prendida (arrancar-terminal.bat o ./arrancar-terminal.sh). Apagada por default.
- Tus herramientas viven en `datos/`, que nunca se sube al repo.
- Si una tuya se llama igual que una de BeeDocs, gana la tuya.

Vuelve a [[inicio]].
