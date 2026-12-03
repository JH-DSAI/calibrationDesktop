# Windows VM Automation Infrastructure

## 0. Current Status (parked since 2026-12-03)

Development is paused. Both VMs are **deallocated** (no compute cost, unreachable) and their NSGs have **no inbound allow rules**. Their static public IPs and disks are kept (they still bill a little), so a restart gets the same address.

| | `calib-win01` (build VM) | `calib-cleanvm` (clean smoke VM) |
|---|---|---|
| Power | Deallocated | Deallocated |
| Inbound SSH/RDP | Closed (rules deleted) | Closed (rules deleted) |
| Password | macOS Keychain on the owner's Mac only, service `calib-win01` (rotated 2026-12-03). No other copy by choice: if it is lost, reset it (below) | `CLEAN_VM_PASSWORD` in the local gitignored `.env` |

**Forgot the password?** Nothing is lost as long as you can still reach resource group `JH-DSAI-SSEC-RSE-TEST-RG` (subscription `JH-DSAI-SSEC-RSE`) in Azure. Start the VM and reset it, then save the new value:

```bash
az vm start -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-win01
az vm user update -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-win01 -u azureuser -p '<new-password>'
```

**Resume work:**

```bash
az vm start -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-win01
# Re-open SSH (and RDP 3389 if needed) for YOUR IP only, never '*':
az network nsg rule create -g JH-DSAI-SSEC-RSE-TEST-RG --nsg-name calib-win01NSG \
  -n ssh-myip --priority 1001 --direction Inbound --access Allow --protocol Tcp \
  --destination-port-ranges 22 --source-address-prefixes "$(curl -s https://api.ipify.org)/32"
# Load the password for scripts/ssh-run.sh and scripts/ssh-push.sh (they keep it if .env lacks it):
export AZURE_VM_PASSWORD="$(security find-generic-password -s calib-win01 -w)"
# ...and when done:
az vm deallocate -g JH-DSAI-SSEC-RSE-TEST-RG -n calib-win01
```

The tables in sections 1–2 below describe the setup as it was while development was active.

## 1. Azure Windows VM Configuration

### 1.1 Basic Info

| Property | Value |
|----------|-------|
| VM name | `calib-win01` |
| Resource group | `JH-DSAI-SSEC-RSE-TEST-RG` |
| Location | `eastus2` |
| Public IP | `20.230.8.21` |
| Private IP | `10.0.0.5` (inside Azure VNet) |
| Username | `azureuser` |
| Status | ⏸ Deallocated (see section 0) |
| .env | `.env` in the project root (gitignored) |

### 1.2 Networking and Security Groups

**NSG (`calib-win01NSG`) rules:**

| Rule Name | Direction | Priority | Port | Source | Action |
|-----------|-----------|----------|------|--------|--------|
| rdp | Inbound | 1000 | 3389 | `*` | Allow |
| ssh | Inbound | 1001 | 22 | `*` | Allow |

**Windows Firewall:**
- OpenSSH Server rule: ✅ Enabled
- RDP rule: ✅ Enabled

**Other NSG (`calibration-win-dev-01NSG`):**
- RDP + SSH: ✅ Rules added

## 2. SSH Connection Configuration

### 2.1 Mac SSH Configuration

**File location:** `~/.ssh/config`

```
Host calib-win
    HostName 20.230.8.21
    User azureuser
    IdentityFile ~/.ssh/calib-win01
    StrictHostKeyChecking no
    ServerAliveInterval 60
    ServerAliveCountMax 3
```

### 2.2 SSH Keys

| File | Description |
|------|-------------|
| Private key | `~/.ssh/calib-win01` |
| Public key | `~/.ssh/calib-win01.pub` |
| VM deploy path | `C:\Users\azureuser\.ssh\authorized_keys` |
| Public key contents | `ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIHNeHi2fwVgNTK1W0kZbVlcTzub3VMt/QPE1UI74A12Y ericliu@wse-dsai-ggp67pg757.win.ad.jhu.edu` |

### 2.3 Authentication Methods

**Current status:**
- ✅ Password Authentication: `yes` (enabled)
- ✅ Public Key Authentication: `yes` (enabled)
- ✅ SSH Server: Running (port 22)

**Note:** Although the public key is configured, Windows SSH configuration may require additional setup. Currently `sshpass` is used for password authentication.

### 2.4 Automation Connection Tool

**Credentials:** the commands below use `sshpass -e`, which reads the password from the `SSHPASS` environment variable. Before running them, `export SSHPASS=...` with the value from your local secret store (`security find-generic-password -s calib-win01 -w`; see section 0); never paste the password into a committed file. `scripts/ssh-run.sh` and `scripts/ssh-push.sh` read `AZURE_VM_PASSWORD`, which is no longer stored in `.env`: export it from the Keychain first, as in section 0.

```bash
# Install sshpass (Mac)
brew install hudochenkov/sshpass/sshpass

# Verify installation
sshpass -V

# Test connection
sshpass -e ssh calib-win "echo 'SSH connection OK'"
```

## 3. Connection Test Commands

### 3.1 Basic Connectivity

```bash
# Port probe
nc -w 5 20.230.8.21 22    # SSH
nc -w 5 20.230.8.21 3389  # RDP

# SSH test
sshpass -e ssh calib-win "hostname && whoami"

# Azure CLI verification
az vm show -n calib-win01 -g JH-DSAI-SSEC-RSE-TEST-RG --query "powerState" -o tsv
```

### 3.2 Windows Environment Verification

```bash
# Check Windows services
sshpass -e ssh calib-win "Get-Service sshd | Select-Object Status, Name"

# Check port listeners
sshpass -e ssh calib-win "Get-NetTCPConnection -LocalPort 22 -State Listen"

# Check firewall rules
sshpass -e ssh calib-win "Get-NetFirewallRule -Name *OpenSSH* | Select-Object Name, Enabled"
```

## 4. Automation Workflow

### 4.1 Controlling Windows VM from Mac

#### 4.1.1 File Transfer

```bash
# Push code from Mac to VM
scp -r -o StrictHostKeyChecking=no src/ azureuser@20.230.8.21:/C/Users/azureuser/projects5/calibrationDesktop/

# Pull build artifacts from VM
scp -r azureuser@20.230.8.21:/C/Users/azureuser/projects5/calibrationDesktop/output/ ./build-artifacts/
```

#### 4.1.2 Run Commands

```bash
# Install R packages on Windows
sshpass -e ssh calib-win "Rscript -e 'install.packages(c(\"rstan\", \"jsonlite\", \"readr\"), repos=\"https://cloud.r-project.org\")'"

# Run Electron build
sshpass -e ssh calib-win "cd C:/Users/azureuser/projects5/calibrationDesktop && npm install && npm run electron:build"

# Run R tests
sshpass -e ssh calib-win "Rscript C:/Users/azureuser/projects5/calibrationDesktop/tests/test_vacalibration_backend.R"
```

### 4.2 Configuring Git on Windows VM

```powershell
# Run in Windows PowerShell
git config --global user.name "azureuser"
git config --global user.email "azureuser@example.com"
git config --global core.autocrlf true

# Initialize Git repository
cd C:\Users\azureuser\projects5\calibrationDesktop
git init
git add .
git commit -m "Initial commit"
```

## 5. Environment Setup

### 5.1 Required Software

| Software | Version | Purpose |
|----------|---------|---------|
| R | 4.4+ | Scientific computing engine |
| Rtools | Matching R version | Stan model compilation |
| Node.js | 22.x | Electron development |
| Git | Latest | Version control |

### 5.2 Installation Script Template

```powershell
# Windows PowerShell script
# File: setup-environment.ps1

# Set execution policy
Set-ExecutionPolicy RemoteSigned -Scope CurrentUser -Force

# Install R
$RInstaller = "$env:TEMP\R-4.4.1-win.exe"
Invoke-WebRequest -Uri "https://cloud.r-project.org/bin/windows/base/R-4.4.1-win.exe" -OutFile $RInstaller
Start-Process -FilePath $RInstaller -ArgumentList "/SILENT" -Wait
Remove-Item $RInstaller

# Install Rtools
$RtoolsInstaller = "$env:TEMP\rtools44.exe"
Invoke-WebRequest -Uri "https://cran.r-project.org/bin/windows/Rtools/rtools44.exe" -OutFile $RtoolsInstaller
Start-Process -FilePath $RtoolsInstaller -ArgumentList "/SILENT" -Wait
Remove-Item $RtoolsInstaller

# Install Node.js
$NodeInstaller = "$env:TEMP\node.msi"
Invoke-WebRequest -Uri "https://nodejs.org/dist/v22.22.2/node-v22.22.2-win-x64.msi" -OutFile $NodeInstaller
Start-Process -FilePath msiexec.exe -ArgumentList "/i $NodeInstaller /quiet" -Wait
Remove-Item $NodeInstaller

# Install Git
$GitInstaller = "$env:TEMP\git.exe"
Invoke-WebRequest -Uri "https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/Git-2.47.1-64-bit.exe" -OutFile $GitInstaller
Start-Process -FilePath $GitInstaller -ArgumentList "/SILENT" -Wait
Remove-Item $GitInstaller

# Verify installation
Write-Host "=== Environment Check ==="
Rscript --version
node --version
npm --version
git --version
```

### 5.3 Install R Packages

```r
# Windows R script
# File: install-r-packages.R

install.packages(c(
  "rstan",
  "vacalibration",
  "jsonlite",
  "readr",
  "openVA"
), repos = "https://cloud.r-project.org")

# Compile Stan models
library(rstan)
pkg_path <- find.package("vacalibration")
stan_dir <- file.path(pkg_path, "stan")

seqcalib <- stan_model(file.path(stan_dir, "seqcalib.stan"))
saveRDS(seqcalib, file.path(stan_dir, "seqcalib.rds"))

seqcalib_mmat <- stan_model(file.path(stan_dir, "seqcalib_mmat.stan"))
saveRDS(seqcalib_mmat, file.path(stan_dir, "seqcalib_mmat.rds"))

message("R packages and Stan models installed successfully!")
```

## 6. Common Issues and Troubleshooting

### 6.1 SSH Connection Failures

| Symptom | Cause | Solution |
|---------|-------|----------|
| `Permission denied` | Password auth not enabled | On Windows, use `sed -i` to uncomment `#PasswordAuthentication yes` |
| `Host key verification failed` | First connection key not accepted | Run `ssh-keyscan -H 20.230.8.21 >> ~/.ssh/known_hosts` |
| `Connection timed out` | NSG rule not effective | Check Azure NSG rules and ensure SSH port allows `*` source |

### 6.2 Windows Installer Failures

| Symptom | Cause | Solution |
|---------|-------|----------|
| `Add-WindowsCapability` hangs | Azure network blocks outbound | Check network config via Azure CLI or Azure portal |
| `Enable-PSRemoting` fails | Network type is Public | Set network to Private on Windows: `Set-NetConnectionProfile -NetworkCategory Private` |

### 6.3 Build Issues

| Symptom | Cause | Solution |
|---------|-------|----------|
| Stan compilation fails | Rtools not installed | Install matching Rtools version |
| npm install fails | Node.js not installed | Install Node.js 22.x |
| Permission errors | Windows path issue | Use forward slashes `C:/path/to/file` or double backslashes `C:\\path\\to\\file` |

## 7. Automation Script Collection

### 7.1 `connect.sh` — Connection Test Script

```bash
#!/bin/bash
# File: connect.sh
# Usage: ./connect.sh

source .env

echo "=== Azure VM Status ==="
az vm show -n $AZURE_VM_NAME -g $AZURE_VM_RESOURCE_GROUP --query "powerState" -o tsv

echo -e "\n=== Network Ports ==="
nc -w 3 20.230.8.21 22 && echo "SSH (22): OPEN" || echo "SSH (22): CLOSED"
nc -w 3 20.230.8.21 3389 && echo "RDP (3389): OPEN" || echo "RDP (3389): CLOSED"

echo -e "\n=== SSH Connection Test ==="
SSHPASS="$AZURE_VM_PASSWORD" sshpass -e ssh -o StrictHostKeyChecking=no $AZURE_VM_USERNAME@20.230.8.21 "echo 'SSH OK' && hostname && whoami"
```

### 7.2 `deploy-code.sh` — Code Push Script

```bash
#!/bin/bash
# File: deploy-code.sh
# Usage: ./deploy-code.sh [source_dir] [target_dir]

source .env

SOURCE_DIR="${1:-.}"
TARGET_DIR="${2:-/C/Users/azureuser/projects5/calibrationDesktop}"

echo "Deploying $SOURCE_DIR to azureuser@20.230.8.21:$TARGET_DIR"
scp -r -o StrictHostKeyChecking=no "$SOURCE_DIR" azureuser@20.230.8.21:"$TARGET_DIR"
echo "Deployment complete!"
```

### 7.3 `run-test.sh` — Test Execution Script

```bash
#!/bin/bash
# File: run-test.sh
# Usage: ./run-test.sh [test_script]

source .env

TEST_SCRIPT="${1:-test_vacalibration_backend.R}"

echo "Running test: $TEST_SCRIPT on Azure VM"
SSHPASS="$AZURE_VM_PASSWORD" sshpass -e ssh -o StrictHostKeyChecking=no $AZURE_VM_USERNAME@20.230.8.21 "Rscript /C/Users/azureuser/projects5/calibrationDesktop/tests/$TEST_SCRIPT"
echo "Test execution complete!"
```

## 8. Summary

### Current Status

| Component | Status |
|-----------|--------|
| Azure VM | ✅ Running |
| SSH Server | ✅ Running, port 22 |
| Windows Firewall | ✅ SSH rule enabled |
| SSH connection | ✅ Password auth available |
| sshpass | ✅ Installed (Mac) |
| R/Rtools/Node.js | ❌ Not installed |
| Git | ❌ Not installed |

### Next Steps

1. ✅ Connect to VM via Windows App (RDP)
2. ✅ Install R 4.4+, Rtools, Node.js 22.x, Git
3. ✅ Initialize Git repository on VM
4. ✅ Install R packages (rstan, vacalibration, jsonlite, readr)
5. ⏳ Push Electron project code from Mac to VM
6. ⏳ Build Electron application on VM
7. ⏳ Run R test suite
8. ⏳ Verify complete automation workflow
