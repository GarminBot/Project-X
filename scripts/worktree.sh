#!/bin/sh
# Legt einen eigenen Worktree fuer EINE Session an — mit allem, was zum
# Arbeiten fehlt, wenn man nur `git worktree add` aufruft.
#
#   sh scripts/worktree.sh <name> [--ios]
#
# Beispiel:  sh scripts/worktree.sh infra
#            sh scripts/worktree.sh ios-sync --ios
#
# WARUM UEBERHAUPT
# Drei Sessions in EINEM Arbeitsbaum teilen sich einen Index. Das erzwingt
# Commits ueber einen temporaeren Index (GIT_INDEX_FILE + update-ref) — und
# genau der laesst HEAD wandern, ohne den Arbeitsbaum anzufassen. So ist der
# Baum am 06.09.2026 zwoelf Commits hinter HEAD zurueckgefallen, ohne dass
# eine einzige Fehlermeldung erschien. Mit je einem Worktree hat jede Session
# ihren eigenen Index, committet normal, die Hooks laufen wieder, und der
# Baum kann per Konstruktion nicht mehr driften.
#
# WARUM NICHT NACH ../projekt-<name>
# Das Repo liegt unter OneDrive/Dokumente. Ein Worktree daneben zoege bei
# jedem Anlegen 542 MB node_modules durch die Synchronisation. Deshalb
# landen sie ausserhalb, unter ~/dev/aicoach/.

set -e

NAME="$1"
if [ -z "$NAME" ]; then
  echo "Aufruf: sh scripts/worktree.sh <name> [--ios]"
  echo ""
  echo "Vorhandene Worktrees:"
  git worktree list
  exit 1
fi

WURZEL=$(git rev-parse --show-toplevel)
BASIS="$HOME/dev/aicoach"
ZIEL="$BASIS/$NAME"

if [ -e "$ZIEL" ]; then
  echo "FEHLER: $ZIEL gibt es schon."
  echo "Entfernen mit:  git worktree remove $ZIEL"
  exit 1
fi

mkdir -p "$BASIS"

echo "== 1/4  Worktree anlegen: $ZIEL  (Zweig: $NAME) =="
if git show-ref --verify --quiet "refs/heads/$NAME"; then
  git worktree add "$ZIEL" "$NAME"
else
  git worktree add "$ZIEL" -b "$NAME" main
fi

# node_modules per robocopy statt cp -r: unter MSYS ist cp bei zehntausenden
# kleinen Dateien um Groessenordnungen langsamer. Ein Junction/Symlink geht
# nicht — Turbopack loest ihn nicht auf.
kopiere() {
  VON="$1"; NACH="$2"
  [ -d "$VON" ] || return 0
  echo "        $VON  ->  $NACH"
  MSYS_NO_PATHCONV=1 robocopy "$(cygpath -w "$VON")" "$(cygpath -w "$NACH")" \
    /E /MT:16 /NFL /NDL /NJH /NJS /NP >/dev/null 2>&1 || true
  # robocopy meldet 0-7 als Erfolg, >=8 als Fehler. Statt den Code zu deuten,
  # pruefen wir das Ergebnis: gibt es das Verzeichnis mit Inhalt?
  if [ ! -d "$NACH" ] || [ -z "$(ls -A "$NACH" 2>/dev/null)" ]; then
    echo "        FEHLER: $NACH ist leer geblieben."
    return 1
  fi
}

echo "== 2/4  web/node_modules kopieren (542 MB, dauert etwas) =="
kopiere "$WURZEL/web/node_modules" "$ZIEL/web/node_modules"

if [ "$2" = "--ios" ]; then
  echo "== 2b/4 ios-sync/node_modules kopieren (307 MB) =="
  kopiere "$WURZEL/ios-sync/node_modules" "$ZIEL/ios-sync/node_modules"
fi

echo "== 3/4  Umgebungsdateien uebernehmen (nicht versioniert) =="
for f in web/.env.local web/.env.production.local; do
  if [ -f "$WURZEL/$f" ]; then
    cp "$WURZEL/$f" "$ZIEL/$f"
    echo "        $f"
  fi
done

echo "== 4/4  Kontrolle =="
cd "$ZIEL"
echo "        Zweig:        $(git rev-parse --abbrev-ref HEAD)"
echo "        HEAD:         $(git rev-parse --short HEAD)"
echo "        sauber:       $([ -z "$(git status --porcelain)" ] && echo ja || echo NEIN)"
echo "        node_modules: $([ -d web/node_modules ] && echo da || echo FEHLT)"
echo "        .env.local:   $([ -f web/.env.local ] && echo da || echo FEHLT)"
echo ""
echo "Fertig. In der Session dorthin wechseln:"
echo "    cd $ZIEL"
echo ""
echo "Von dort aus nach main zurueckspielen, sobald ein Block fertig ist:"
echo "    git fetch origin && git rebase origin/main && git push origin $NAME"
echo "  oder direkt:  git checkout main && git merge --ff-only $NAME  (im Hauptbaum)"
