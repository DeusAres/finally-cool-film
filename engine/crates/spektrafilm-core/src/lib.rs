pub mod color_reference;
pub mod data;
pub mod enlarger;
pub mod frontier;
pub mod gamut_compression;
pub mod input_gamut;
pub mod mallett;
pub mod narrowband;
pub mod neutral_filters;
pub mod params;
pub mod pipeline;
pub mod print_morph;
pub mod profile;
pub mod projection;
pub mod spectral_service;
pub mod stages;
pub mod vfs;

/// The film data the tests read: the app's own (web/data), the only copy in the repository.
#[cfg(test)]
pub(crate) fn test_data_dir() -> std::path::PathBuf {
    std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../../web/data")
}
