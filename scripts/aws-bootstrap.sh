#!/usr/bin/env bash
# Prepares a fresh Ubuntu EC2 instance for Holyfake: Docker, Compose, git and swap.
# Run once on the server:   bash aws-bootstrap.sh
# It holds no secrets and can be run again safely.
set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

sudo apt-get update -y
sudo apt-get install -y git

# The web build needs more memory than a small instance has. 4 GB of swap covers it.
if ! sudo swapon --show | grep -q /swapfile; then
  sudo fallocate -l 4G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

if [ ! -d "$HOME/holyfake" ]; then
  git clone https://github.com/hoangducbach/holyfake.git "$HOME/holyfake"
fi

echo
echo "Ready. Log out and back in so 'docker' works without sudo, then follow docs/deploy-aws.md from step 4."
