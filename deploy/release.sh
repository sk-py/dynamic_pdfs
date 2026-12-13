#!/bin/sh
set -eu

usage() { echo "Usage: sh release.sh {publish|deploy} v1.2.3" >&2; exit 2; }
[ "$#" -eq 2 ] || usage
tag=$2
printf '%s\n' "$tag" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$' || usage

case "$1" in
  publish)
    branch=$(git symbolic-ref --short HEAD)
    if [ -n "$(git status --porcelain)" ]; then
      echo "Commit the changes you want to release first." >&2
      exit 1
    fi
    # Push both refs together; a rejected tag also leaves the remote branch untouched.
    git push --atomic origin "HEAD:refs/heads/$branch" "HEAD:refs/tags/$tag"
    ;;
  deploy)
    cd "$(dirname "$0")"
    [ -f .env ] || { echo "Run the installed script beside the VM's .env file." >&2; exit 1; }
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    gh release download "$tag" --repo sk-py/dynamic_pdfs -p pdf-deploy.tar.gz -D "$work"
    tar -xzf "$work/pdf-deploy.tar.gz" -C "$work"
    for file in compose.prod.yml deploy.sh documents.nginx.conf; do
      mv "$work/$file" "./$file"
    done
    if [ -f "$work/release.sh" ]; then mv "$work/release.sh" ./release.sh; fi
    sh ./deploy.sh "$tag"
    ;;
  *) usage ;;
esac
