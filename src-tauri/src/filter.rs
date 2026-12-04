use crate::models::{AssetType, WindowsAsset};

/// Raw GitHub release asset fields needed for classification and ranking.
#[derive(Debug, Clone)]
pub struct RawReleaseAsset {
    pub id: u64,
    pub name: String,
    pub browser_download_url: String,
    pub size: u64,
    pub content_type: Option<String>,
}

const CHECKSUM_EXTENSIONS: &[&str] = &[
    ".sha256",
    ".sha512",
    ".md5",
    ".sig",
    ".asc",
    ".blockmap",
    ".txt",
    ".pem",
    ".crt",
    ".json",
    ".yml",
    ".yaml",
];

const MOBILE_EXTENSIONS: &[&str] = &[".apk", ".aab", ".ipa"];
const MACOS_EXTENSIONS: &[&str] = &[".dmg", ".pkg"];
const LINUX_EXTENSIONS: &[&str] = &[
    ".deb",
    ".rpm",
    ".appimage",
    ".snap",
    ".flatpak",
    ".tar.xz",
    ".tar.bz2",
    ".tar.zst",
    ".txz",
];

const MACOS_TOKENS: &[&str] = &["darwin", "macos", "osx", "mac"];
const LINUX_TOKENS: &[&str] = &[
    "linux",
    "ubuntu",
    "debian",
    "fedora",
    "archlinux",
    "freebsd",
    "openbsd",
    "netbsd",
    "appimage",
];
const MOBILE_TOKENS: &[&str] = &["android", "ios", "iphone", "ipad"];

const WINDOWS_PRIMARY_TOKENS: &[&str] = &[
    "win",
    "win32",
    "win64",
    "windows",
    "msvc",
    "mingw",
    "pc-windows",
    "x64",
    "x86_64",
    "arm64",
];

const PORTABLE_TOKENS: &[&str] = &["portable", "standalone", "noinstall"];

/// Classifies all release assets and sorts them by priority:
/// - Priority 1: Windows installers, MSIs, portable executables, and Windows-targeted archives
/// - Priority 2: Audio/desktop plugins (.vst3, .clap, .dll), browser extensions (.xpi, .crx), and generic archives
/// - Priority 3: macOS / Linux / Mobile packages, other files, and checksums
pub fn rank_and_classify_assets(assets: &[RawReleaseAsset]) -> Vec<WindowsAsset> {
    let mut ranked: Vec<(u8, u8, usize, WindowsAsset)> = assets
        .iter()
        .enumerate()
        .filter_map(|(idx, raw)| classify_asset(raw).map(|(p, sub, item)| (p, sub, idx, item)))
        .collect();

    ranked.sort_by_key(|(p, sub, idx, _)| (*p, *sub, *idx));
    ranked.into_iter().map(|(_, _, _, item)| item).collect()
}

/// Kept for backwards compatibility; delegates to `rank_and_classify_assets`.
pub fn filter_windows_assets(assets: &[RawReleaseAsset]) -> Vec<WindowsAsset> {
    rank_and_classify_assets(assets)
}

fn classify_asset(asset: &RawReleaseAsset) -> Option<(u8, u8, WindowsAsset)> {
    let name_lower = asset.name.trim().to_ascii_lowercase();
    let url_lower = asset.browser_download_url.trim().to_ascii_lowercase();

    if name_lower.is_empty() || url_lower.is_empty() {
        return None;
    }

    let url_path = url_path_part(&url_lower);
    let name_tokens = tokenize(&name_lower);
    let url_tokens = tokenize(url_path);

    let has_macos_token =
        contains_any_token(&name_tokens, MACOS_TOKENS) || contains_any_token(&url_tokens, MACOS_TOKENS);
    let has_linux_token =
        contains_any_token(&name_tokens, LINUX_TOKENS) || contains_any_token(&url_tokens, LINUX_TOKENS);
    let has_mobile_token =
        contains_any_token(&name_tokens, MOBILE_TOKENS) || contains_any_token(&url_tokens, MOBILE_TOKENS);
    let has_non_windows_token = has_macos_token || has_linux_token || has_mobile_token;

    let is_portable =
        contains_any_token(&name_tokens, PORTABLE_TOKENS) || contains_any_token(&url_tokens, PORTABLE_TOKENS);
    let has_windows_token = contains_any_token(&name_tokens, WINDOWS_PRIMARY_TOKENS)
        || contains_any_token(&url_tokens, WINDOWS_PRIMARY_TOKENS);

    let (asset_type, priority, sub_rank) = if ends_with_any(&name_lower, CHECKSUM_EXTENSIONS)
        || ends_with_any(url_path, CHECKSUM_EXTENSIONS)
    {
        (AssetType::Checksum, 3, 4)
    } else if ends_with_any(&name_lower, MOBILE_EXTENSIONS) || ends_with_any(url_path, MOBILE_EXTENSIONS) {
        (AssetType::Mobile, 3, 2)
    } else if ends_with_any(&name_lower, MACOS_EXTENSIONS) || ends_with_any(url_path, MACOS_EXTENSIONS) {
        (AssetType::Macos, 3, 0)
    } else if ends_with_any(&name_lower, LINUX_EXTENSIONS) || ends_with_any(url_path, LINUX_EXTENSIONS) {
        (AssetType::Linux, 3, 1)
    } else if name_lower.ends_with(".msi") || url_path.ends_with(".msi") {
        (AssetType::Msi, 1, 1)
    } else if name_lower.ends_with(".exe") || url_path.ends_with(".exe") {
        if is_portable {
            (AssetType::Portable, 1, 2)
        } else {
            (AssetType::Installer, 1, 0)
        }
    } else if ends_with_any(&name_lower, &[".vst3", ".clap", ".dll"])
        || ends_with_any(url_path, &[".vst3", ".clap", ".dll"])
    {
        if has_macos_token {
            (AssetType::Macos, 3, 0)
        } else if has_linux_token {
            (AssetType::Linux, 3, 1)
        } else {
            (AssetType::Plugin, 2, 0)
        }
    } else if ends_with_any(&name_lower, &[".xpi", ".crx"])
        || ends_with_any(url_path, &[".xpi", ".crx"])
    {
        (AssetType::Extension, 2, 1)
    } else if ends_with_any(&name_lower, &[".zip", ".7z"])
        || ends_with_any(url_path, &[".zip", ".7z"])
    {
        if has_macos_token {
            (AssetType::Macos, 3, 0)
        } else if has_linux_token {
            (AssetType::Linux, 3, 1)
        } else if has_mobile_token {
            (AssetType::Mobile, 3, 2)
        } else if (is_portable || has_windows_token) && !has_non_windows_token {
            (AssetType::Portable, 1, 2)
        } else {
            (AssetType::Archive, 2, 2)
        }
    } else if ends_with_any(&name_lower, &[".tar.gz", ".tgz"])
        || ends_with_any(url_path, &[".tar.gz", ".tgz"])
    {
        if has_macos_token {
            (AssetType::Macos, 3, 0)
        } else if has_linux_token {
            (AssetType::Linux, 3, 1)
        } else if has_mobile_token {
            (AssetType::Mobile, 3, 2)
        } else {
            (AssetType::Archive, 2, 2)
        }
    } else if has_macos_token {
        (AssetType::Macos, 3, 0)
    } else if has_linux_token {
        (AssetType::Linux, 3, 1)
    } else if has_mobile_token {
        (AssetType::Mobile, 3, 2)
    } else {
        (AssetType::Other, 3, 3)
    };

    Some((
        priority,
        sub_rank,
        WindowsAsset {
            id: asset.id,
            name: asset.name.clone(),
            download_url: asset.browser_download_url.clone(),
            size: asset.size,
            content_type: asset.content_type.clone(),
            asset_type,
            priority,
        },
    ))
}

fn ends_with_any(value: &str, extensions: &[&str]) -> bool {
    extensions.iter().any(|ext| value.ends_with(ext))
}

fn url_path_part(value: &str) -> &str {
    value
        .split('?')
        .next()
        .unwrap_or(value)
        .split('#')
        .next()
        .unwrap_or(value)
}

fn tokenize(value: &str) -> Vec<&str> {
    value
        .split(|c: char| !c.is_ascii_alphanumeric())
        .filter(|t| !t.is_empty())
        .collect()
}

fn contains_any_token(tokens: &[&str], targets: &[&str]) -> bool {
    tokens.iter().any(|t| targets.contains(t))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn raw(id: u64, name: &str, url: &str) -> RawReleaseAsset {
        RawReleaseAsset {
            id,
            name: name.to_string(),
            browser_download_url: url.to_string(),
            size: 1024,
            content_type: None,
        }
    }

    #[test]
    fn ranks_windows_first_plugins_second_and_other_os_checksums_last() {
        let assets = vec![
            raw(1, "SHA256SUMS.txt", "https://example.com/SHA256SUMS.txt"),
            raw(2, "MyApp-1.2.0.dmg", "https://example.com/MyApp-1.2.0.dmg"),
            raw(3, "MyApp-1.2.0.apk", "https://example.com/MyApp-1.2.0.apk"),
            raw(4, "MySynth.vst3", "https://example.com/MySynth.vst3"),
            raw(5, "MyExtension.xpi", "https://example.com/MyExtension.xpi"),
            raw(6, "MyApp-generic.zip", "https://example.com/MyApp-generic.zip"),
            raw(7, "MyApp-1.2.0-win64-portable.zip", "https://example.com/MyApp-1.2.0-win64-portable.zip"),
            raw(8, "MyApp-1.2.0-x64.msi", "https://example.com/MyApp-1.2.0-x64.msi"),
            raw(9, "MyApp-1.2.0-win-x64-setup.exe", "https://example.com/MyApp-1.2.0-win-x64-setup.exe"),
            raw(10, "MyApp-1.2.0-linux-x64.tar.gz", "https://example.com/MyApp-1.2.0-linux-x64.tar.gz"),
        ];

        let ranked = rank_and_classify_assets(&assets);
        assert_eq!(ranked.len(), 10);

        // Priority 1: Windows primary (.exe, .msi, Windows .zip)
        assert_eq!(ranked[0].id, 9);
        assert_eq!(ranked[0].asset_type, AssetType::Installer);
        assert_eq!(ranked[0].priority, 1);

        assert_eq!(ranked[1].id, 8);
        assert_eq!(ranked[1].asset_type, AssetType::Msi);
        assert_eq!(ranked[1].priority, 1);

        assert_eq!(ranked[2].id, 7);
        assert_eq!(ranked[2].asset_type, AssetType::Portable);
        assert_eq!(ranked[2].priority, 1);

        // Priority 2: Plugins, Extensions, Generic Archives
        assert_eq!(ranked[3].id, 4);
        assert_eq!(ranked[3].asset_type, AssetType::Plugin);
        assert_eq!(ranked[3].priority, 2);

        assert_eq!(ranked[4].id, 5);
        assert_eq!(ranked[4].asset_type, AssetType::Extension);
        assert_eq!(ranked[4].priority, 2);

        assert_eq!(ranked[5].id, 6);
        assert_eq!(ranked[5].asset_type, AssetType::Archive);
        assert_eq!(ranked[5].priority, 2);

        // Priority 3: Other OS & Checksums kept at bottom
        assert_eq!(ranked[6].id, 2);
        assert_eq!(ranked[6].asset_type, AssetType::Macos);
        assert_eq!(ranked[6].priority, 3);

        assert_eq!(ranked[7].id, 10);
        assert_eq!(ranked[7].asset_type, AssetType::Linux);
        assert_eq!(ranked[7].priority, 3);

        assert_eq!(ranked[8].id, 3);
        assert_eq!(ranked[8].asset_type, AssetType::Mobile);
        assert_eq!(ranked[8].priority, 3);

        assert_eq!(ranked[9].id, 1);
        assert_eq!(ranked[9].asset_type, AssetType::Checksum);
        assert_eq!(ranked[9].priority, 3);
    }

    #[test]
    fn classifies_non_windows_token_in_url_as_priority_3() {
        let assets = vec![raw(
            1,
            "release.zip",
            "https://example.com/downloads/macos/release.zip?token=abc",
        )];

        let ranked = rank_and_classify_assets(&assets);
        assert_eq!(ranked.len(), 1);
        assert_eq!(ranked[0].asset_type, AssetType::Macos);
        assert_eq!(ranked[0].priority, 3);
    }

    #[test]
    fn does_not_false_positive_on_substrings_like_macro() {
        let assets = vec![raw(
            1,
            "MacroPad-2.0-win64-setup.exe",
            "https://github.com/acme/macropad/releases/download/v2.0/MacroPad-2.0-win64-setup.exe",
        )];

        let ranked = rank_and_classify_assets(&assets);
        assert_eq!(ranked.len(), 1);
        assert_eq!(ranked[0].asset_type, AssetType::Installer);
        assert_eq!(ranked[0].priority, 1);
    }

    #[test]
    fn classifies_plugins_and_extensions_by_platform() {
        let assets = vec![
            raw(1, "Synth-macos.vst3", "https://example.com/Synth-macos.vst3"),
            raw(2, "Synth-win64.vst3", "https://example.com/Synth-win64.vst3"),
            raw(3, "Ext.crx", "https://example.com/Ext.crx"),
        ];

        let ranked = rank_and_classify_assets(&assets);
        assert_eq!(ranked.len(), 3);
        assert_eq!(ranked[0].id, 2);
        assert_eq!(ranked[0].asset_type, AssetType::Plugin);
        assert_eq!(ranked[0].priority, 2);

        assert_eq!(ranked[1].id, 3);
        assert_eq!(ranked[1].asset_type, AssetType::Extension);
        assert_eq!(ranked[1].priority, 2);

        assert_eq!(ranked[2].id, 1);
        assert_eq!(ranked[2].asset_type, AssetType::Macos);
        assert_eq!(ranked[2].priority, 3);
    }
}
