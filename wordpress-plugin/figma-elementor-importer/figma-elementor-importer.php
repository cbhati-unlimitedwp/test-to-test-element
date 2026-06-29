<?php
/**
 * Plugin Name: Figma Elementor Importer 
 * Description: Imports converted Figma payloads into Elementor pages through a custom REST endpoint.
 * Version: 1.4.0
 * Author: Chetan Bhati
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

final class Figma_Elementor_Importer {
	const ROUTE_NAMESPACE = 'figma-elementor/v1';
	const ROUTE_IMPORT    = '/import';
	const ELEMENTOR_VERSION = '3.20.0';

	public function __construct() {
		add_action( 'init', array( $this, 'register_post_meta' ) );
		add_action( 'rest_api_init', array( $this, 'register_routes' ) );
		add_action( 'elementor/element/after_add_attributes', array( $this, 'apply_figma_elementor_extras' ), 10, 1 );
		add_action( 'add_meta_boxes', array( $this, 'register_figma_import_meta_box' ) );
		add_action( 'admin_notices', array( $this, 'render_import_confidence_admin_notice' ) );
	}

	/**
	 * Expose import QA meta to the block editor REST API (read-only for editors).
	 */
	public function register_post_meta() {
		register_post_meta(
			'page',
			'_figma_elementor_import',
			array(
				'type'              => 'string',
				'single'            => true,
				'show_in_rest'      => true,
				'auth_callback'     => function () {
					return current_user_can( 'edit_pages' );
				},
				'sanitize_callback' => function ( $value ) {
					if ( ! is_string( $value ) ) {
						return '';
					}
					$decoded = json_decode( $value, true );
					if ( ! is_array( $decoded ) ) {
						return '';
					}
					return wp_slash( wp_json_encode( $this->sanitize_figma_import_meta( $decoded ) ) );
				},
			)
		);
	}

	/**
	 * @param int $post_id Post ID.
	 * @return array<string, mixed>
	 */
	private function get_figma_import_meta( $post_id ) {
		$post_id = absint( $post_id );
		if ( $post_id < 1 ) {
			return array();
		}

		$raw = get_post_meta( $post_id, '_figma_elementor_import', true );
		if ( is_array( $raw ) ) {
			return $raw;
		}
		if ( ! is_string( $raw ) || '' === $raw ) {
			return array();
		}

		$decoded = json_decode( $raw, true );
		return is_array( $decoded ) ? $decoded : array();
	}

	public function register_figma_import_meta_box() {
		add_meta_box(
			'figma_elementor_import_qa',
			__( 'Figma import QA', 'figma-elementor-importer' ),
			array( $this, 'render_figma_import_meta_box' ),
			'page',
			'side',
			'high'
		);
	}

	/**
	 * @param \WP_Post $post Current post.
	 */
	public function render_figma_import_meta_box( $post ) {
		$meta = $this->get_figma_import_meta( $post->ID );
		if ( empty( $meta ) ) {
			echo '<p class="description">' . esc_html__( 'No Figma import metadata on this page.', 'figma-elementor-importer' ) . '</p>';
			return;
		}

		$confidence = isset( $meta['confidence'] ) && is_array( $meta['confidence'] ) ? $meta['confidence'] : array();
		$bands      = isset( $confidence['bandCounts'] ) && is_array( $confidence['bandCounts'] ) ? $confidence['bandCounts'] : array();
		$high       = absint( $bands['high'] ?? 0 );
		$medium     = absint( $bands['medium'] ?? 0 );
		$low        = absint( $bands['low'] ?? 0 );
		$low_roots  = isset( $confidence['lowConfidenceRoots'] ) && is_array( $confidence['lowConfidenceRoots'] )
			? $confidence['lowConfidenceRoots']
			: array();
		$ir_version = isset( $meta['irVersion'] ) ? sanitize_text_field( (string) $meta['irVersion'] ) : '';

		echo '<p style="margin:0 0 8px"><strong>' . esc_html__( 'Layout confidence', 'figma-elementor-importer' ) . '</strong></p>';
		echo '<ul style="margin:0 0 10px;padding-left:18px">';
		printf( '<li>%s: %d</li>', esc_html__( 'High', 'figma-elementor-importer' ), $high );
		printf( '<li>%s: %d</li>', esc_html__( 'Medium', 'figma-elementor-importer' ), $medium );
		printf( '<li>%s: %d</li>', esc_html__( 'Low', 'figma-elementor-importer' ), $low );
		echo '</ul>';

		if ( $ir_version ) {
			printf(
				'<p class="description" style="margin:0 0 8px">%s</p>',
				esc_html(
					sprintf(
						/* translators: %s: IR schema version */
						__( 'IR version: %s', 'figma-elementor-importer' ),
						$ir_version
					)
				)
			);
		}

		$tokens = isset( $meta['designTokens'] ) && is_array( $meta['designTokens'] ) ? $meta['designTokens'] : array();
		if ( ! empty( $tokens ) ) {
			$color_count = absint( $tokens['colorCount'] ?? 0 );
			$type_count  = absint( $tokens['typographyCount'] ?? 0 );
			printf(
				'<p class="description" style="margin:8px 0 0">%s</p>',
				esc_html(
					sprintf(
						/* translators: 1: color count, 2: typography count */
						__( 'Design tokens: %1$d colors, %2$d type styles (apply in Site Settings).', 'figma-elementor-importer' ),
						$color_count,
						$type_count
					)
				)
			);
		}

		$kit_globals = isset( $meta['kitGlobals'] ) && is_array( $meta['kitGlobals'] ) ? $meta['kitGlobals'] : array();
		if ( ! empty( $kit_globals ) ) {
			$kg_colors = absint( $kit_globals['colorCount'] ?? 0 );
			$kg_typo   = absint( $kit_globals['typographyCount'] ?? 0 );
			$applied   = ! empty( $kit_globals['applied'] );
			printf(
				'<p class="description" style="margin:8px 0 0">%s</p>',
				esc_html(
					sprintf(
						/* translators: 1: color count, 2: typography count, 3: applied yes/no */
						__( 'Kit globals: %1$d color(s), %2$d type style(s)%3$s.', 'figma-elementor-importer' ),
						$kg_colors,
						$kg_typo,
						$applied ? __( ' (merged into Site Settings)', 'figma-elementor-importer' ) : ''
					)
				)
			);
		}

		$planner_mode = isset( $meta['plannerMode'] ) ? sanitize_text_field( (string) $meta['plannerMode'] ) : '';
		if ( $planner_mode ) {
			printf(
				'<p class="description" style="margin:8px 0 0"><strong>%s</strong> %s</p>',
				esc_html__( 'Planner mode:', 'figma-elementor-importer' ),
				esc_html( $planner_mode )
			);
		}

		$plan = isset( $meta['conversionPlan'] ) && is_array( $meta['conversionPlan'] ) ? $meta['conversionPlan'] : array();
		if ( ! empty( $plan ) ) {
			$sc = absint( $plan['sectionCount'] ?? 0 );
			printf(
				'<p style="margin:8px 0 4px"><strong>%s</strong> (%s)</p>',
				esc_html__( 'Conversion plan', 'figma-elementor-importer' ),
				esc_html( (string) $sc )
			);
			$sum = isset( $plan['summary'] ) && is_array( $plan['summary'] ) ? $plan['summary'] : array();
			printf(
				'<ul style="margin:0;padding-left:18px;font-size:12px"><li>%s</li><li>%s</li><li>%s</li></ul>',
				esc_html(
					sprintf(
						/* translators: 1: editable count */
						__( 'Editable: %d', 'figma-elementor-importer' ),
						absint( $sum['editableCount'] ?? 0 )
					)
				),
				esc_html(
					sprintf(
						/* translators: 1: hybrid count */
						__( 'Hybrid: %d', 'figma-elementor-importer' ),
						absint( $sum['hybridCount'] ?? 0 )
					)
				),
				esc_html(
					sprintf(
						/* translators: 1: manual count */
						__( 'Manual review: %d', 'figma-elementor-importer' ),
						absint( $sum['manualReviewCount'] ?? 0 )
					)
				)
			);
		}

		$qs = isset( $meta['qualityScore'] ) && is_array( $meta['qualityScore'] ) ? $meta['qualityScore'] : array();
		if ( ! empty( $qs ) ) {
			$vs = isset( $qs['visualScore'] ) ? round( (float) $qs['visualScore'], 3 ) : 0;
			$pass = ! empty( $qs['passedThreshold'] );
			printf(
				'<p style="margin:10px 0 4px"><strong>%s</strong> %s (%s)</p>',
				esc_html__( 'Visual QA score', 'figma-elementor-importer' ),
				esc_html( (string) $vs ),
				$pass ? esc_html__( 'pass', 'figma-elementor-importer' ) : esc_html__( 'below threshold', 'figma-elementor-importer' )
			);
		}

		if ( ! empty( $low_roots ) ) {
			echo '<p style="margin:0 0 6px;color:#8f222d"><strong>' . esc_html__( 'Review in Elementor', 'figma-elementor-importer' ) . '</strong></p>';
			echo '<ul style="margin:0;padding-left:18px;font-size:12px">';
			foreach ( $low_roots as $entry ) {
				if ( ! is_array( $entry ) ) {
					continue;
				}
				$id    = sanitize_text_field( (string) ( $entry['id'] ?? '' ) );
				$score = is_numeric( $entry['score'] ?? null ) ? (float) $entry['score'] : 0;
				if ( '' === $id ) {
					continue;
				}
				printf(
					'<li><code>%s</code> (%.2f)</li>',
					esc_html( $id ),
					$score
				);
			}
			echo '</ul>';
		} else {
			echo '<p class="description" style="margin:0">' . esc_html__( 'No low-confidence top-level sections flagged.', 'figma-elementor-importer' ) . '</p>';
		}
	}

	public function render_import_confidence_admin_notice() {
		if ( ! is_admin() || ! function_exists( 'get_current_screen' ) ) {
			return;
		}

		$screen = get_current_screen();
		if ( ! $screen || 'page' !== $screen->post_type || 'post' !== $screen->base ) {
			return;
		}

		global $post;
		if ( ! $post || ! isset( $post->ID ) ) {
			return;
		}

		$meta = $this->get_figma_import_meta( $post->ID );
		if ( empty( $meta['confidence'] ) || ! is_array( $meta['confidence'] ) ) {
			return;
		}

		$low_root_count = absint( $meta['confidence']['lowConfidenceRootCount'] ?? 0 );
		if ( $low_root_count < 1 ) {
			return;
		}

		$needs_manual = absint( $meta['confidence']['needsManualCount'] ?? 0 );
		$class        = 'notice notice-warning is-dismissible';
		$message      = sprintf(
			/* translators: 1: number of low-confidence sections, 2: total subtrees needing manual review */
			_n(
				'Figma import: %1$d top-level section has low layout confidence — open the Figma import QA box and verify flex layout in Elementor before publishing.',
				'Figma import: %1$d top-level sections have low layout confidence — open the Figma import QA box and verify flex layout in Elementor before publishing.',
				$low_root_count,
				'figma-elementor-importer'
			),
			$low_root_count
		);

		if ( $needs_manual > $low_root_count ) {
			$message .= ' ' . sprintf(
				/* translators: %d: subtree count */
				__( '(%d total subtrees flagged needs_manual.)', 'figma-elementor-importer' ),
				$needs_manual
			);
		}

		printf( '<div class="%1$s"><p>%2$s</p></div>', esc_attr( $class ), esc_html( $message ) );
	}

	/**
	 * Applies vendor settings Elementor does not natively support: stacked box-shadows
	 * and gradient strokes (border-image).
	 *
	 * @param \Elementor\Element_Base $element Element instance.
	 */
	public function apply_figma_elementor_extras( $element ) {
		if ( ! is_object( $element ) || ! method_exists( $element, 'get_settings_for_display' ) ) {
			return;
		}

		$parts = array();

		$stack = $element->get_settings_for_display( 'figma_shadow_stack_css' );
		if ( is_string( $stack ) && '' !== $stack && strlen( $stack ) <= 2000 ) {
			if ( false === strpos( $stack, '{' ) && false === strpos( $stack, '}' ) && false === strpos( $stack, ';' ) ) {
				$parts[] = 'box-shadow: ' . esc_attr( $stack );
			}
		}

		$gradient_border = $element->get_settings_for_display( 'figma_gradient_border_css' );
		if ( is_string( $gradient_border ) && '' !== $gradient_border && strlen( $gradient_border ) <= 2000 ) {
			if ( false === strpos( $gradient_border, '{' ) && false === strpos( $gradient_border, '}' ) && false === strpos( $gradient_border, '<' ) ) {
				$parts[] = $gradient_border;
			}
		}

		if ( empty( $parts ) ) {
			return;
		}

		$element->add_render_attribute( '_wrapper', 'style', implode( ';', $parts ) );
	}

	public function register_routes() {
		register_rest_route(
			self::ROUTE_NAMESPACE,
			self::ROUTE_IMPORT,
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'import_document' ),
				'permission_callback' => array( $this, 'can_import' ),
				'args'                => array(
					'title'    => array(
						'type'     => 'string',
						'required' => false,
					),
					'status'   => array(
						'type'     => 'string',
						'required' => false,
					),
					'pageId'   => array(
						'type'     => 'integer',
						'required' => false,
					),
					'document' => array(
						'type'     => 'object',
						'required' => true,
					),
					'applyKitTokens' => array(
						'type'     => 'boolean',
						'required' => false,
					),
					'skipPage' => array(
						'type'     => 'boolean',
						'required' => false,
					),
				),
			)
		);

		register_rest_route(
			self::ROUTE_NAMESPACE,
			'/page-elementor-data',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'callback'            => array( $this, 'get_page_elementor_data' ),
				'permission_callback' => array( $this, 'can_import' ),
				'args'                => array(
					'pageId' => array(
						'type'     => 'integer',
						'required' => true,
					),
				),
			)
		);

		register_rest_route(
			self::ROUTE_NAMESPACE,
			'/page-figma-import-meta',
			array(
				'methods'             => WP_REST_Server::CREATABLE,
				'callback'            => array( $this, 'merge_page_figma_import_meta' ),
				'permission_callback' => array( $this, 'can_import' ),
				'args'                => array(
					'pageId'       => array(
						'type'     => 'integer',
						'required' => true,
					),
					'qualityScore' => array(
						'type'     => 'object',
						'required' => false,
					),
				),
			)
		);
	}

	public function can_import() {
		return current_user_can( 'edit_pages' );
	}

	/**
	 * Merge visual QA / quality score into existing Figma import meta (post-import).
	 *
	 * @param WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	/**
	 * Return stored Elementor JSON for section-level replace flows.
	 *
	 * @param WP_REST_Request $request Request.
	 * @return \WP_REST_Response|\WP_Error
	 */
	public function get_page_elementor_data( WP_REST_Request $request ) {
		$page_id = absint( $request->get_param( 'pageId' ) );
		if ( $page_id < 1 ) {
			return new WP_Error( 'invalid_page', 'pageId is required.', array( 'status' => 400 ) );
		}

		$post = get_post( $page_id );
		if ( ! $post || 'page' !== $post->post_type ) {
			return new WP_Error( 'invalid_page', 'Target must be a page.', array( 'status' => 400 ) );
		}

		$raw = get_post_meta( $page_id, '_elementor_data', true );
		$content = array();
		if ( is_string( $raw ) && '' !== $raw ) {
			$decoded = json_decode( $raw, true );
			if ( is_array( $decoded ) ) {
				$content = $decoded;
			}
		}

		return rest_ensure_response(
			array(
				'success' => true,
				'pageId'  => $page_id,
				'content' => $content,
			)
		);
	}

	public function merge_page_figma_import_meta( WP_REST_Request $request ) {
		$page_id = absint( $request->get_param( 'pageId' ) );
		if ( $page_id < 1 ) {
			return new WP_Error( 'invalid_page', 'pageId is required.', array( 'status' => 400 ) );
		}

		$post = get_post( $page_id );
		if ( ! $post || 'page' !== $post->post_type ) {
			return new WP_Error( 'invalid_page', 'Target must be a page.', array( 'status' => 400 ) );
		}

		$meta = $this->get_figma_import_meta( $page_id );
		if ( empty( $meta ) ) {
			return new WP_Error( 'missing_meta', 'No existing Figma import metadata on this page.', array( 'status' => 400 ) );
		}

		$qs = $request->get_param( 'qualityScore' );
		if ( is_array( $qs ) ) {
			$meta['qualityScore'] = $this->sanitize_quality_score( $qs );
		}

		$plan = $request->get_param( 'conversionPlan' );
		if ( is_array( $plan ) ) {
			$meta['conversionPlan'] = $this->sanitize_conversion_plan_compact( $plan );
		}

		$planner_mode = $request->get_param( 'plannerMode' );
		if ( is_string( $planner_mode ) && $planner_mode !== '' ) {
			$mode = sanitize_key( $planner_mode );
			if ( in_array( $mode, array( 'editable', 'hybrid', 'perfect_match' ), true ) ) {
				$meta['plannerMode'] = $mode;
			}
		}

		$dm = $request->get_param( 'designMessiness' );
		if ( is_array( $dm ) ) {
			$meta['designMessiness'] = array(
				'maxMessinessScore'       => isset( $dm['maxMessinessScore'] ) ? round( (float) $dm['maxMessinessScore'], 3 ) : 0,
				'recommendation'          => sanitize_text_field( (string) ( $dm['recommendation'] ?? '' ) ),
				'highMessyRegionCount'    => isset( $dm['highMessyRegionCount'] ) ? absint( $dm['highMessyRegionCount'] ) : 0,
				'mediumMessyRegionCount'  => isset( $dm['mediumMessyRegionCount'] ) ? absint( $dm['mediumMessyRegionCount'] ) : 0,
			);
		}

		update_post_meta( $page_id, '_figma_elementor_import', wp_slash( wp_json_encode( $this->sanitize_figma_import_meta( $meta ) ) ) );

		return rest_ensure_response(
			array(
				'success' => true,
				'pageId'  => $page_id,
			)
		);
	}

	/**
	 * @param array $raw Quality score payload from Node.
	 * @return array<string, mixed>
	 */
	private function sanitize_quality_score( array $raw ) {
		$out = array(
			'version'          => sanitize_text_field( (string) ( $raw['version'] ?? '1.0' ) ),
			'visualScore'      => isset( $raw['visualScore'] ) ? round( (float) $raw['visualScore'], 3 ) : 0,
			'passedThreshold'  => ! empty( $raw['passedThreshold'] ),
			'threshold'        => isset( $raw['threshold'] ) ? round( (float) $raw['threshold'], 3 ) : 0.8,
			'comparedAt'       => sanitize_text_field( (string) ( $raw['comparedAt'] ?? '' ) ),
		);
		return $out;
	}

	public function import_document( WP_REST_Request $request ) {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return new WP_Error(
				'elementor_required',
				'Elementor must be installed and active before importing pages.',
				array( 'status' => 400 )
			);
		}

		$document = $request->get_param( 'document' );
		if ( ! is_array( $document ) ) {
			return new WP_Error( 'invalid_document', 'Document payload is required.', array( 'status' => 400 ) );
		}

		$page_id = absint( $request->get_param( 'pageId' ) );
		$title   = sanitize_text_field( $request->get_param( 'title' ) ?: ( $document['title'] ?? 'Figma Export' ) );
		$status  = sanitize_key( $request->get_param( 'status' ) ?: 'draft' );
		$content = isset( $document['content'] ) && is_array( $document['content'] ) ? $document['content'] : array();
		$page_settings = array();
		if ( isset( $document['page_settings'] ) && is_array( $document['page_settings'] ) ) {
			$page_settings = $this->sanitize_elementor_page_settings( $document['page_settings'] );
		}

		$figma_import = array();
		$kit_globals_patch = array();
		if ( isset( $document['figmaImport'] ) && is_array( $document['figmaImport'] ) ) {
			$figma_import = $this->sanitize_figma_import_meta( $document['figmaImport'] );
			if ( isset( $document['figmaImport']['kitGlobalsPatch'] ) && is_array( $document['figmaImport']['kitGlobalsPatch'] ) ) {
				$kit_globals_patch = $this->sanitize_kit_globals_patch( $document['figmaImport']['kitGlobalsPatch'] );
			}
		}

		$apply_kit_tokens = (bool) $request->get_param( 'applyKitTokens' );

		$skip_page  = (bool) $request->get_param( 'skipPage' );
		$identity   = isset( $document['figmaIdentity'] ) && is_array( $document['figmaIdentity'] )
			? $this->sanitize_figma_identity( $document['figmaIdentity'] )
			: $this->default_figma_identity();

		// Template-only export (exportType=header|footer): create/update template,
		// optionally a nav menu, and return — no page is created.
		if ( $skip_page || 'header' === $identity['exportType'] || 'footer' === $identity['exportType'] ) {
			$global_templates_result = isset( $document['templates'] ) && is_array( $document['templates'] )
				? $this->apply_global_templates(
					$document['templates'],
					isset( $document['navMenu'] ) && is_array( $document['navMenu'] ) ? $document['navMenu'] : null,
					$identity,
					0
				)
				: array( 'header' => null, 'footer' => null, 'navMenu' => null );

			return rest_ensure_response( array(
				'success'         => true,
				'mode'            => 'template_only',
				'identity'        => $identity,
				'globalTemplates' => $global_templates_result,
			) );
		}

		$post_data = array(
			'post_type'   => 'page',
			'post_title'  => $title,
			'post_status' => $status,
		);

		if ( $page_id > 0 ) {
			$post_data['ID'] = $page_id;
			$page_id         = wp_update_post( wp_slash( $post_data ), true );
		} else {
			$page_id = wp_insert_post( wp_slash( $post_data ), true );
		}

		if ( is_wp_error( $page_id ) ) {
			return $page_id;
		}

		update_post_meta( $page_id, '_elementor_edit_mode', 'builder' );
		update_post_meta( $page_id, '_elementor_template_type', 'wp-page' );
		update_post_meta( $page_id, '_elementor_version', self::ELEMENTOR_VERSION );
		update_post_meta( $page_id, '_elementor_page_settings', $page_settings );
		update_post_meta( $page_id, '_elementor_data', wp_slash( wp_json_encode( $content ) ) );

		$page_template = isset( $document['pageTemplate'] ) ? sanitize_key( (string) $document['pageTemplate'] ) : '';
		if ( in_array( $page_template, array( 'elementor_canvas', 'elementor_header_footer', 'default' ), true ) ) {
			update_post_meta( $page_id, '_wp_page_template', $page_template );
		}

		if ( ! empty( $figma_import ) ) {
			update_post_meta( $page_id, '_figma_elementor_import', wp_slash( wp_json_encode( $figma_import ) ) );
		}

		$global_templates_result = array(
			'header' => null,
			'footer' => null,
			'navMenu' => null,
		);
		if ( isset( $document['templates'] ) && is_array( $document['templates'] ) ) {
			$global_templates_result = $this->apply_global_templates(
				$document['templates'],
				isset( $document['navMenu'] ) && is_array( $document['navMenu'] ) ? $document['navMenu'] : null,
				$identity,
				$page_id
			);
		}

		// Phase F2: persist identity + template links on the page itself so
		// re-imports can find / replace the right templates.
		$this->save_identity_meta( $page_id, $identity, $global_templates_result );

		$document_instance = \Elementor\Plugin::$instance->documents->get( $page_id );
		if ( ! $document_instance ) {
			return new WP_Error(
				'elementor_document_unavailable',
				'Elementor could not initialize a document for the imported page.',
				array( 'status' => 500 )
			);
		}

		$document_instance->save( array( 'elements' => $content, 'settings' => $page_settings ) );

		$kit_globals_result = array( 'applied' => false );
		if ( $apply_kit_tokens && ! empty( $kit_globals_patch ) ) {
			$kit_globals_result = $this->apply_kit_globals_patch( $kit_globals_patch );
			if ( is_wp_error( $kit_globals_result ) ) {
				return $kit_globals_result;
			}
			if ( ! empty( $figma_import ) ) {
				$figma_import['kitGlobals'] = array(
					'colorCount'       => absint( $kit_globals_result['colorCount'] ?? 0 ),
					'typographyCount'  => absint( $kit_globals_result['typographyCount'] ?? 0 ),
					'applied'          => ! empty( $kit_globals_result['applied'] ),
				);
				update_post_meta( $page_id, '_figma_elementor_import', wp_slash( wp_json_encode( $figma_import ) ) );
			}
		}

		return rest_ensure_response(
			array(
				'success'        => true,
				'pageId'         => $page_id,
				'status'         => get_post_status( $page_id ),
				'link'           => get_permalink( $page_id ),
				'editUrl'        => admin_url( 'post.php?post=' . $page_id . '&action=elementor' ),
				'figmaImport'    => $figma_import,
				'kitGlobals'     => $kit_globals_result,
				'globalTemplates' => $global_templates_result,
				'document'       => array(
					'title'   => $title,
					'type'    => $document['type'] ?? 'page',
					'version' => $document['version'] ?? '0.4',
					'content' => $content,
				),
			)
		);
	}

	/**
	 * Phase F2 — create/reuse/replace/skip Elementor Theme Builder header &
	 * footer templates per design (projectSlug + designSlug), plus the matching
	 * per-design WordPress nav menu.
	 *
	 * Modes:
	 *   - smart_auto                : reuse if found by key, otherwise create
	 *   - create_new_templates      : always create; version on conflict
	 *   - reuse_existing_templates  : find-only; warn + skip when no match
	 *   - replace_existing_templates: find by key + overwrite content; create if missing
	 *   - skip_header_footer        : do nothing
	 *
	 * Display conditions are only written when
	 * `identity.applyTemplatesGlobally === true`. Scope is either "this-page"
	 * (default) or "site".
	 *
	 * @param array      $templates
	 * @param array|null $nav_menu
	 * @param array      $identity
	 * @param int        $page_id For per-page display conditions; 0 when none.
	 * @return array
	 */
	private function apply_global_templates( array $templates, $nav_menu, array $identity, $page_id ) {
		$out = array(
			'header'   => null,
			'footer'   => null,
			'navMenu'  => null,
			'mode'     => $identity['headerFooterMode'],
			'warnings' => array(),
		);

		if ( 'skip_header_footer' === $identity['headerFooterMode'] ) {
			$out['warnings'][] = 'skip_header_footer mode: no templates created or modified.';
			return $out;
		}

		// 1. Nav menu first so the menu slug exists for header rendering.
		if ( is_array( $nav_menu ) && ! empty( $nav_menu['items'] ) && is_array( $nav_menu['items'] ) ) {
			$out['navMenu'] = $this->upsert_nav_menu_keyed(
				isset( $nav_menu['slug'] ) ? (string) $nav_menu['slug'] : '',
				isset( $nav_menu['name'] ) ? (string) $nav_menu['name'] : '',
				$nav_menu['items'],
				$identity
			);
		}

		// 2. Header template
		if ( isset( $templates['header'] ) && is_array( $templates['header'] ) ) {
			$out['header'] = $this->upsert_theme_template_v2( $templates['header'], 'header', $identity, $page_id );
		}

		// 3. Footer template
		if ( isset( $templates['footer'] ) && is_array( $templates['footer'] ) ) {
			$out['footer'] = $this->upsert_theme_template_v2( $templates['footer'], 'footer', $identity, $page_id );
		}

		// Surface aggregated warnings from each sub-call.
		foreach ( array( 'header', 'footer', 'navMenu' ) as $key ) {
			if ( ! empty( $out[ $key ]['warning'] ) ) {
				$out['warnings'][] = $out[ $key ]['warning'];
			}
		}

		return $out;
	}

	/**
	 * @param array  $template_payload
	 * @param string $template_type 'header'|'footer'
	 * @param array  $identity
	 * @param int    $page_id
	 * @return array
	 */
	private function upsert_theme_template_v2( array $template_payload, $template_type, array $identity, $page_id ) {
		$template_type = in_array( $template_type, array( 'header', 'footer' ), true ) ? $template_type : 'header';
		$mode          = $identity['headerFooterMode'];
		$key           = isset( $template_payload['key'] ) ? sanitize_text_field( (string) $template_payload['key'] ) : '';
		if ( '' === $key ) {
			return array( 'created' => false, 'reason' => 'missing-template-key' );
		}

		$content = isset( $template_payload['content'] ) && is_array( $template_payload['content'] )
			? $template_payload['content']
			: array();
		if ( empty( $content ) ) {
			return array( 'created' => false, 'reason' => 'empty-content', 'key' => $key );
		}

		$title         = isset( $template_payload['title'] )
			? sanitize_text_field( (string) $template_payload['title'] )
			: ( isset( $template_payload['name'] ) ? sanitize_text_field( (string) $template_payload['name'] ) : ucfirst( $template_type ) );
		$post_slug     = isset( $template_payload['postSlug'] ) ? sanitize_title( (string) $template_payload['postSlug'] ) : '';
		$source_node_id = isset( $template_payload['sourceNodeId'] ) ? (string) $template_payload['sourceNodeId'] : '';

		$existing_id   = $this->find_template_id_by_key( $key, $template_type );

		// Resolve mode → effective action: 'reuse' | 'replace' | 'create' | 'create_versioned' | 'skip'
		$action     = 'create';
		$warning    = '';
		switch ( $mode ) {
			case 'reuse_existing_templates':
				if ( $existing_id > 0 ) {
					$action = 'reuse';
				} else {
					$action  = 'skip';
					$warning = sprintf( 'reuse_existing_templates: no template found for key "%s" — continuing without %s.', $key, $template_type );
				}
				break;
			case 'replace_existing_templates':
				$action = $existing_id > 0 ? 'replace' : 'create';
				if ( 0 === $existing_id ) {
					$warning = sprintf( 'replace_existing_templates: no template found for key "%s" — created a new one.', $key );
				}
				break;
			case 'create_new_templates':
				$action = $existing_id > 0 ? 'create_versioned' : 'create';
				break;
			case 'smart_auto':
			default:
				$action = $existing_id > 0 ? 'reuse' : 'create';
				break;
		}

		if ( 'skip' === $action ) {
			return array(
				'action'  => 'skip',
				'key'     => $key,
				'type'    => $template_type,
				'warning' => $warning,
			);
		}

		if ( 'reuse' === $action ) {
			$this->set_template_display_conditions( $existing_id, $identity, $page_id );
			return array(
				'action'     => 'reuse',
				'key'        => $key,
				'type'       => $template_type,
				'templateId' => $existing_id,
				'editUrl'    => admin_url( 'post.php?post=' . $existing_id . '&action=elementor' ),
			);
		}

		// 'replace' or 'create' or 'create_versioned'
		$post_data = array(
			'post_type'   => 'elementor_library',
			'post_title'  => $title,
			'post_status' => 'publish',
		);
		$effective_key = $key;
		if ( 'replace' === $action ) {
			$post_data['ID'] = $existing_id;
			if ( '' !== $post_slug ) {
				$post_data['post_name'] = $post_slug;
			}
			$template_id = wp_update_post( wp_slash( $post_data ), true );
		} else {
			if ( 'create_versioned' === $action ) {
				$version = $this->next_template_version( $key, $template_type );
				$effective_key = $key . '__v' . $version;
				$post_data['post_title'] = $title . ' (v' . $version . ')';
				if ( '' !== $post_slug ) {
					$post_data['post_name'] = $post_slug . '-v' . $version;
				}
			} elseif ( '' !== $post_slug ) {
				$post_data['post_name'] = $post_slug;
			}
			$template_id = wp_insert_post( wp_slash( $post_data ), true );
		}

		if ( is_wp_error( $template_id ) || ! $template_id ) {
			return array( 'action' => $action, 'created' => false, 'reason' => 'insert-failed', 'key' => $key );
		}

		update_post_meta( $template_id, '_elementor_edit_mode', 'builder' );
		update_post_meta( $template_id, '_elementor_template_type', $template_type );
		update_post_meta( $template_id, '_elementor_version', self::ELEMENTOR_VERSION );
		update_post_meta( $template_id, '_elementor_data', wp_slash( wp_json_encode( $content ) ) );
		update_post_meta( $template_id, '_figma_template_key', $effective_key );
		update_post_meta( $template_id, '_figma_template_type', $template_type );
		update_post_meta( $template_id, '_figma_project_slug', $identity['projectSlug'] );
		update_post_meta( $template_id, '_figma_design_slug', $identity['designSlug'] );
		update_post_meta( $template_id, '_figma_import_run_id', $identity['importRunId'] );
		if ( '' !== $source_node_id ) {
			update_post_meta( $template_id, '_figma_template_source_node_id', $source_node_id );
		}

		$this->set_template_display_conditions( $template_id, $identity, $page_id );

		return array(
			'action'     => $action,
			'key'        => $effective_key,
			'type'       => $template_type,
			'templateId' => absint( $template_id ),
			'title'      => $post_data['post_title'],
			'editUrl'    => admin_url( 'post.php?post=' . absint( $template_id ) . '&action=elementor' ),
			'warning'    => $warning,
		);
	}

	/**
	 * Find an `elementor_library` post id by `_figma_template_key` + template type.
	 *
	 * @param string $key
	 * @param string $template_type
	 * @return int 0 when none
	 */
	private function find_template_id_by_key( $key, $template_type ) {
		$query = new WP_Query( array(
			'post_type'      => 'elementor_library',
			'post_status'    => 'any',
			'posts_per_page' => 1,
			'fields'         => 'ids',
			'no_found_rows'  => true,
			'meta_query'     => array(
				array(
					'key'   => '_figma_template_key',
					'value' => $key,
				),
				array(
					'key'   => '_elementor_template_type',
					'value' => $template_type,
				),
			),
		) );
		return ! empty( $query->posts ) ? absint( $query->posts[0] ) : 0;
	}

	/**
	 * Next available version number for a versioned create_new_templates call.
	 * Scans `<key>__v<N>` rows; returns max(N)+1 (starting at 2).
	 *
	 * @param string $key
	 * @param string $template_type
	 * @return int >= 2
	 */
	private function next_template_version( $key, $template_type ) {
		global $wpdb;
		$like = $wpdb->esc_like( $key . '__v' ) . '%';
		$ids = $wpdb->get_col(
			$wpdb->prepare(
				"SELECT post_id FROM {$wpdb->postmeta} WHERE meta_key = %s AND meta_value LIKE %s",
				'_figma_template_key',
				$like
			)
		);
		$max = 1;
		if ( is_array( $ids ) && ! empty( $ids ) ) {
			foreach ( $ids as $pid ) {
				$value = (string) get_post_meta( absint( $pid ), '_figma_template_key', true );
				if ( preg_match( '/__v(\d+)$/', $value, $m ) ) {
					$v = (int) $m[1];
					if ( $v > $max ) {
						$max = $v;
					}
				}
			}
		}
		return $max + 1;
	}

	/**
	 * Write display conditions on a template per identity scope.
	 *
	 * Behavior:
	 *   - applyTemplatesGlobally === false → REMOVE conditions entirely so the
	 *     template is a passive saved block; it never auto-renders site-wide.
	 *   - applyTemplatesGlobally === true + globalScope === 'this-page' →
	 *     include only the imported page id (or singular when page_id is 0).
	 *   - applyTemplatesGlobally === true + globalScope === 'site'      →
	 *     include entire site (legacy F1 behavior).
	 *
	 * @param int   $template_id
	 * @param array $identity
	 * @param int   $page_id
	 */
	private function set_template_display_conditions( $template_id, array $identity, $page_id ) {
		if ( empty( $identity['applyTemplatesGlobally'] ) ) {
			delete_post_meta( $template_id, '_elementor_conditions' );
			return;
		}

		$scope = isset( $identity['globalScope'] ) ? (string) $identity['globalScope'] : 'this-page';
		if ( 'site' === $scope ) {
			$conditions = array(
				array( 'type' => 'include', 'name' => 'general', 'sub_name' => '', 'sub_id' => '' ),
			);
		} elseif ( 'this-page' === $scope && $page_id > 0 ) {
			$conditions = array(
				array(
					'type'    => 'include',
					'name'    => 'singular',
					'sub_name' => 'in_singular',
					'sub_id'  => (int) $page_id,
				),
			);
		} else {
			// Safe fallback when page_id is unknown (e.g. template-only export).
			$conditions = array(
				array( 'type' => 'include', 'name' => 'singular', 'sub_name' => 'in_singular', 'sub_id' => 0 ),
			);
		}
		update_post_meta( $template_id, '_elementor_conditions', $conditions );
	}

	/**
	 * Per-design nav menu upsert. Mirrors header/footer mode semantics.
	 *
	 * @param string $slug
	 * @param string $name
	 * @param array  $items
	 * @param array  $identity
	 * @return array
	 */
	private function upsert_nav_menu_keyed( $slug, $name, array $items, array $identity ) {
		$slug = sanitize_title( $slug );
		$name = sanitize_text_field( $name );
		if ( '' === $slug ) {
			return array( 'created' => false, 'reason' => 'empty-slug' );
		}
		$mode = $identity['headerFooterMode'];

		$existing = wp_get_nav_menu_object( $slug );
		$has_existing = $existing && ! is_wp_error( $existing );
		$menu_id = $has_existing ? absint( $existing->term_id ) : 0;

		if ( 'reuse_existing_templates' === $mode && ! $has_existing ) {
			return array( 'created' => false, 'reused' => false, 'warning' => 'reuse_existing_templates: nav menu "' . $slug . '" not found.' );
		}

		if ( 'reuse_existing_templates' === $mode && $has_existing ) {
			return array( 'reused' => true, 'menuId' => $menu_id, 'slug' => $slug );
		}

		if ( 'create_new_templates' === $mode && $has_existing ) {
			$version = 2;
			while ( true ) {
				$versioned_slug = $slug . '-v' . $version;
				$probe = wp_get_nav_menu_object( $versioned_slug );
				if ( ! $probe || is_wp_error( $probe ) ) {
					$slug = $versioned_slug;
					$name = $name . ' (v' . $version . ')';
					break;
				}
				$version += 1;
				if ( $version > 50 ) {
					break;
				}
			}
			$menu_id = wp_create_nav_menu( $name );
			$has_existing = false;
		} elseif ( ! $has_existing ) {
			$menu_id = wp_create_nav_menu( $name );
			if ( is_wp_error( $menu_id ) || ! $menu_id ) {
				return array( 'created' => false, 'reason' => 'create-failed' );
			}
			wp_update_term( $menu_id, 'nav_menu', array( 'slug' => $slug, 'name' => $name ) );
		} elseif ( $has_existing ) {
			// replace_existing_templates or smart_auto with existing → clear items and refill.
			$existing_items = wp_get_nav_menu_items( $menu_id );
			if ( is_array( $existing_items ) ) {
				foreach ( $existing_items as $existing_item ) {
					wp_delete_post( $existing_item->ID, true );
				}
			}
		}

		$added = 0;
		foreach ( $items as $item ) {
			if ( ! is_array( $item ) ) continue;
			$label = sanitize_text_field( (string) ( $item['label'] ?? '' ) );
			if ( '' === $label ) continue;
			$url = isset( $item['url'] ) ? esc_url_raw( (string) $item['url'] ) : '#';
			$inserted = wp_update_nav_menu_item( $menu_id, 0, array(
				'menu-item-title'  => $label,
				'menu-item-url'    => $url,
				'menu-item-status' => 'publish',
				'menu-item-type'   => 'custom',
			) );
			if ( ! is_wp_error( $inserted ) ) {
				$added += 1;
			}
		}

		return array(
			'created'   => ! $has_existing,
			'reused'    => false,
			'menuId'    => absint( $menu_id ),
			'slug'      => $slug,
			'name'      => $name,
			'itemCount' => $added,
		);
	}

	/**
	 * Normalize the figmaIdentity block.
	 *
	 * @param array $raw
	 * @return array
	 */
	private function sanitize_figma_identity( array $raw ) {
		$valid_modes = array(
			'smart_auto',
			'create_new_templates',
			'reuse_existing_templates',
			'replace_existing_templates',
			'skip_header_footer',
		);
		$mode = isset( $raw['headerFooterMode'] ) && in_array( $raw['headerFooterMode'], $valid_modes, true )
			? $raw['headerFooterMode']
			: 'smart_auto';

		$export_type = isset( $raw['exportType'] ) && in_array( $raw['exportType'], array( 'page', 'header', 'footer' ), true )
			? $raw['exportType']
			: 'page';

		$scope = isset( $raw['globalScope'] ) && in_array( $raw['globalScope'], array( 'this-page', 'site' ), true )
			? $raw['globalScope']
			: 'this-page';

		return array(
			'projectSlug'           => sanitize_title( (string) ( $raw['projectSlug'] ?? 'default' ) ) ?: 'default',
			'designSlug'            => sanitize_title( (string) ( $raw['designSlug'] ?? 'design' ) ) ?: 'design',
			'pageSlug'              => sanitize_title( (string) ( $raw['pageSlug'] ?? '' ) ),
			'importRunId'           => sanitize_text_field( (string) ( $raw['importRunId'] ?? '' ) ),
			'exportType'            => $export_type,
			'headerFooterMode'      => $mode,
			'applyTemplatesGlobally' => ! empty( $raw['applyTemplatesGlobally'] ),
			'globalScope'           => $scope,
		);
	}

	private function default_figma_identity() {
		return array(
			'projectSlug'           => 'default',
			'designSlug'            => 'design',
			'pageSlug'              => '',
			'importRunId'           => '',
			'exportType'            => 'page',
			'headerFooterMode'      => 'smart_auto',
			'applyTemplatesGlobally' => false,
			'globalScope'           => 'this-page',
		);
	}

	/**
	 * Save identity + template link meta on the imported page itself.
	 *
	 * @param int   $page_id
	 * @param array $identity
	 * @param array $global_templates_result
	 */
	private function save_identity_meta( $page_id, array $identity, array $global_templates_result ) {
		if ( $page_id < 1 ) return;
		update_post_meta( $page_id, '_figma_project_slug', $identity['projectSlug'] );
		update_post_meta( $page_id, '_figma_design_slug', $identity['designSlug'] );
		update_post_meta( $page_id, '_figma_page_slug', $identity['pageSlug'] );
		update_post_meta( $page_id, '_figma_import_run_id', $identity['importRunId'] );
		update_post_meta( $page_id, '_figma_header_footer_mode', $identity['headerFooterMode'] );

		if ( isset( $global_templates_result['header']['templateId'] ) ) {
			update_post_meta( $page_id, '_figma_header_template_id', absint( $global_templates_result['header']['templateId'] ) );
		} else {
			delete_post_meta( $page_id, '_figma_header_template_id' );
		}
		if ( isset( $global_templates_result['footer']['templateId'] ) ) {
			update_post_meta( $page_id, '_figma_footer_template_id', absint( $global_templates_result['footer']['templateId'] ) );
		} else {
			delete_post_meta( $page_id, '_figma_footer_template_id' );
		}
	}

	/**
	 * Merge Figma-derived colors and typography into the active Elementor kit (upsert by _id).
	 *
	 * @param array $patch Sanitized kit globals patch.
	 * @return array|\WP_Error
	 */
	private function apply_kit_globals_patch( array $patch ) {
		if ( ! class_exists( '\Elementor\Plugin' ) ) {
			return new WP_Error(
				'elementor_required',
				'Elementor must be active to apply kit globals.',
				array( 'status' => 400 )
			);
		}

		$kits_manager = \Elementor\Plugin::$instance->kits_manager;
		if ( ! $kits_manager || ! method_exists( $kits_manager, 'get_active_id' ) ) {
			return new WP_Error(
				'elementor_kit_unavailable',
				'Elementor kit manager is not available.',
				array( 'status' => 500 )
			);
		}

		$kit_id = absint( $kits_manager->get_active_id() );
		if ( $kit_id < 1 ) {
			return new WP_Error(
				'elementor_kit_missing',
				'No active Elementor kit found.',
				array( 'status' => 400 )
			);
		}

		$settings = get_post_meta( $kit_id, '_elementor_page_settings', true );
		if ( ! is_array( $settings ) ) {
			$settings = array();
		}

		$color_rows = isset( $patch['custom_colors'] ) && is_array( $patch['custom_colors'] ) ? $patch['custom_colors'] : array();
		$typo_rows  = isset( $patch['custom_typography'] ) && is_array( $patch['custom_typography'] ) ? $patch['custom_typography'] : array();

		if ( empty( $color_rows ) && empty( $typo_rows ) ) {
			return array(
				'applied'          => false,
				'colorCount'       => 0,
				'typographyCount'  => 0,
			);
		}

		if ( ! empty( $color_rows ) ) {
			$settings['custom_colors'] = $this->upsert_kit_repeater_rows(
				isset( $settings['custom_colors'] ) && is_array( $settings['custom_colors'] ) ? $settings['custom_colors'] : array(),
				$color_rows
			);
		}

		if ( ! empty( $typo_rows ) ) {
			$settings['custom_typography'] = $this->upsert_kit_repeater_rows(
				isset( $settings['custom_typography'] ) && is_array( $settings['custom_typography'] ) ? $settings['custom_typography'] : array(),
				$typo_rows
			);
		}

		update_post_meta( $kit_id, '_elementor_page_settings', $settings );

		$kit_document = \Elementor\Plugin::$instance->documents->get( $kit_id );
		if ( $kit_document && method_exists( $kit_document, 'save' ) ) {
			$kit_document->save(
				array(
					'settings' => $settings,
				)
			);
		}

		if ( class_exists( '\Elementor\Plugin' ) && isset( \Elementor\Plugin::$instance->files_manager ) ) {
			\Elementor\Plugin::$instance->files_manager->clear_cache();
		}

		return array(
			'applied'          => true,
			'kitId'            => $kit_id,
			'colorCount'       => count( $color_rows ),
			'typographyCount'  => count( $typo_rows ),
		);
	}

	/**
	 * @param array $existing Current kit repeater rows.
	 * @param array $incoming Rows to upsert (must include _id).
	 * @return array
	 */
	private function upsert_kit_repeater_rows( array $existing, array $incoming ) {
		$by_id = array();
		foreach ( $existing as $row ) {
			if ( ! is_array( $row ) ) {
				continue;
			}
			$id = isset( $row['_id'] ) ? sanitize_key( (string) $row['_id'] ) : '';
			if ( '' !== $id ) {
				$by_id[ $id ] = $row;
			}
		}
		foreach ( $incoming as $row ) {
			if ( ! is_array( $row ) || empty( $row['_id'] ) ) {
				continue;
			}
			$id = sanitize_key( (string) $row['_id'] );
			if ( '' === $id || 0 !== strpos( $id, 'figma_' ) ) {
				continue;
			}
			$by_id[ $id ] = $row;
		}
		return array_values( $by_id );
	}

	/**
	 * @param array $raw Patch from converted document figmaImport.kitGlobalsPatch.
	 * @return array
	 */
	private function sanitize_kit_globals_patch( array $raw ) {
		$out = array();

		if ( isset( $raw['custom_colors'] ) && is_array( $raw['custom_colors'] ) ) {
			$colors = array();
			foreach ( $raw['custom_colors'] as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$id = sanitize_key( (string) ( $row['_id'] ?? '' ) );
				$hex = sanitize_hex_color( (string) ( $row['color'] ?? '' ) );
				if ( '' === $id || ! $hex || 0 !== strpos( $id, 'figma_' ) ) {
					continue;
				}
				$colors[] = array(
					'_id'   => $id,
					'title' => sanitize_text_field( (string) ( $row['title'] ?? $id ) ),
					'color' => $hex,
				);
			}
			if ( ! empty( $colors ) ) {
				$out['custom_colors'] = array_slice( $colors, 0, 12 );
			}
		}

		if ( isset( $raw['custom_typography'] ) && is_array( $raw['custom_typography'] ) ) {
			$typography = array();
			foreach ( $raw['custom_typography'] as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$id = sanitize_key( (string) ( $row['_id'] ?? '' ) );
				if ( '' === $id || 0 !== strpos( $id, 'figma_' ) ) {
					continue;
				}
				$family = sanitize_text_field( (string) ( $row['typography_font_family'] ?? '' ) );
				if ( '' === $family ) {
					continue;
				}
				$size = isset( $row['typography_font_size'] ) && is_array( $row['typography_font_size'] )
					? $row['typography_font_size']
					: array();
				$entry = array(
					'_id'                      => $id,
					'title'                    => sanitize_text_field( (string) ( $row['title'] ?? $id ) ),
					'typography_typography'    => 'custom',
					'typography_font_family'   => $family,
					'typography_font_size'     => array(
						'unit'  => 'px',
						'size'  => isset( $size['size'] ) && is_numeric( $size['size'] ) ? (float) $size['size'] : 16,
						'sizes' => array(),
					),
				);
				if ( isset( $row['typography_font_weight'] ) && is_numeric( $row['typography_font_weight'] ) ) {
					$entry['typography_font_weight'] = (string) absint( $row['typography_font_weight'] );
				}
				$typography[] = $entry;
			}
			if ( ! empty( $typography ) ) {
				$out['custom_typography'] = array_slice( $typography, 0, 8 );
			}
		}

		return $out;
	}

	/**
	 * Keeps only JSON-safe import metadata (confidence summary, IR version).
	 *
	 * @param array $raw Payload figmaImport object.
	 * @return array
	 */
	private function sanitize_figma_import_meta( array $raw ) {
		$out = array();

		if ( isset( $raw['irVersion'] ) ) {
			$out['irVersion'] = sanitize_text_field( (string) $raw['irVersion'] );
		}

		if ( isset( $raw['plannerMode'] ) ) {
			$mode = sanitize_key( (string) $raw['plannerMode'] );
			if ( in_array( $mode, array( 'editable', 'hybrid', 'perfect_match' ), true ) ) {
				$out['plannerMode'] = $mode;
			}
		}

		if ( isset( $raw['designTokens'] ) && is_array( $raw['designTokens'] ) ) {
			$tokens = $raw['designTokens'];
			$out['designTokens'] = array(
				'version'          => sanitize_text_field( (string) ( $tokens['version'] ?? '1.0' ) ),
				'colorCount'       => isset( $tokens['colorCount'] ) ? absint( $tokens['colorCount'] ) : 0,
				'typographyCount'  => isset( $tokens['typographyCount'] ) ? absint( $tokens['typographyCount'] ) : 0,
			);
		}

		if ( isset( $raw['kitGlobals'] ) && is_array( $raw['kitGlobals'] ) ) {
			$globals = $raw['kitGlobals'];
			$out['kitGlobals'] = array(
				'colorCount'      => isset( $globals['colorCount'] ) ? absint( $globals['colorCount'] ) : 0,
				'typographyCount' => isset( $globals['typographyCount'] ) ? absint( $globals['typographyCount'] ) : 0,
				'applied'         => ! empty( $globals['applied'] ),
			);
		}

		if ( isset( $raw['conversionPlan'] ) && is_array( $raw['conversionPlan'] ) ) {
			$out['conversionPlan'] = $this->sanitize_conversion_plan_compact( $raw['conversionPlan'] );
		}

		if ( isset( $raw['responsive'] ) && is_array( $raw['responsive'] ) ) {
			$resp = $raw['responsive'];
			$out['responsive'] = array(
				'mode'                           => sanitize_key( (string) ( $resp['mode'] ?? '' ) ),
				'primaryBreakpoint'              => sanitize_key( (string) ( $resp['primaryBreakpoint'] ?? '' ) ),
				'frameCount'                     => isset( $resp['frameCount'] ) ? absint( $resp['frameCount'] ) : 0,
				'mergedResponsiveContainerCount' => isset( $resp['mergedResponsiveContainerCount'] ) ? absint( $resp['mergedResponsiveContainerCount'] ) : 0,
				'mergedGapOverrideCount'         => isset( $resp['mergedGapOverrideCount'] ) ? absint( $resp['mergedGapOverrideCount'] ) : 0,
				'mergedHideOverrideCount'        => isset( $resp['mergedHideOverrideCount'] ) ? absint( $resp['mergedHideOverrideCount'] ) : 0,
				'alternateOnlyInjectedCount'     => isset( $resp['alternateOnlyInjectedCount'] ) ? absint( $resp['alternateOnlyInjectedCount'] ) : 0,
			);
			if ( isset( $resp['omittedBreakpoints'] ) && is_array( $resp['omittedBreakpoints'] ) ) {
				$out['responsive']['omittedBreakpoints'] = array_map( 'sanitize_key', array_slice( $resp['omittedBreakpoints'], 0, 8 ) );
			}
		}

		if ( isset( $raw['fallback'] ) && is_array( $raw['fallback'] ) ) {
			$fb = $raw['fallback'];
			$out['fallback'] = array(
				'rasterSliceCandidateRootCount' => isset( $fb['rasterSliceCandidateRootCount'] ) ? absint( $fb['rasterSliceCandidateRootCount'] ) : 0,
				'rasterSliceCandidateCount'     => isset( $fb['rasterSliceCandidateCount'] ) ? absint( $fb['rasterSliceCandidateCount'] ) : 0,
			);
		}

		if ( isset( $raw['qualityScore'] ) && is_array( $raw['qualityScore'] ) ) {
			$out['qualityScore'] = $this->sanitize_quality_score( $raw['qualityScore'] );
		}

		if ( isset( $raw['confidence'] ) && is_array( $raw['confidence'] ) ) {
			$confidence = $raw['confidence'];
			$bands      = array();
			if ( isset( $confidence['bandCounts'] ) && is_array( $confidence['bandCounts'] ) ) {
				foreach ( array( 'high', 'medium', 'low' ) as $band ) {
					if ( isset( $confidence['bandCounts'][ $band ] ) ) {
						$bands[ $band ] = absint( $confidence['bandCounts'][ $band ] );
					}
				}
			}

			$low_roots = array();
			if ( isset( $confidence['lowConfidenceRoots'] ) && is_array( $confidence['lowConfidenceRoots'] ) ) {
				foreach ( $confidence['lowConfidenceRoots'] as $entry ) {
					if ( ! is_array( $entry ) ) {
						continue;
					}
					$low_roots[] = array(
						'id'    => sanitize_text_field( (string) ( $entry['id'] ?? '' ) ),
						'score' => is_numeric( $entry['score'] ?? null ) ? (float) $entry['score'] : 0,
					);
				}
			}

			$out['confidence'] = array(
				'bandCounts'               => $bands,
				'needsManualCount'         => isset( $confidence['needsManualCount'] ) ? absint( $confidence['needsManualCount'] ) : 0,
				'lowConfidenceRootCount'   => isset( $confidence['lowConfidenceRootCount'] ) ? absint( $confidence['lowConfidenceRootCount'] ) : 0,
				'lowConfidenceRoots'       => $low_roots,
			);
		}

		return $out;
	}

	/**
	 * @param array $raw Compact conversion plan from Node.
	 * @return array<string, mixed>
	 */
	private function sanitize_conversion_plan_compact( array $raw ) {
		$strategies = array();
		if ( isset( $raw['strategies'] ) && is_array( $raw['strategies'] ) ) {
			foreach ( array_slice( $raw['strategies'], 0, 80 ) as $row ) {
				if ( ! is_array( $row ) ) {
					continue;
				}
				$strategies[] = array(
					'sourceNodeId' => sanitize_text_field( (string) ( $row['sourceNodeId'] ?? '' ) ),
					'strategy'     => sanitize_key( (string) ( $row['strategy'] ?? '' ) ),
					'confidence'   => isset( $row['confidence'] ) ? round( (float) $row['confidence'], 3 ) : 0,
					'sectionType'  => sanitize_key( (string) ( $row['sectionType'] ?? 'generic' ) ),
				);
			}
		}

		$summary = array();
		if ( isset( $raw['summary'] ) && is_array( $raw['summary'] ) ) {
			$s = $raw['summary'];
			foreach ( array( 'editableCount', 'svgFallbackCount', 'pngFallbackCount', 'hybridCount', 'manualReviewCount' ) as $k ) {
				$summary[ $k ] = isset( $s[ $k ] ) ? absint( $s[ $k ] ) : 0;
			}
		}

		$mode = sanitize_key( (string) ( $raw['mode'] ?? 'hybrid' ) );
		if ( ! in_array( $mode, array( 'editable', 'hybrid', 'perfect_match' ), true ) ) {
			$mode = 'hybrid';
		}

		return array(
			'version'      => sanitize_text_field( (string) ( $raw['version'] ?? '1.0' ) ),
			'mode'         => $mode,
			'summary'      => $summary,
			'sectionCount' => isset( $raw['sectionCount'] ) ? absint( $raw['sectionCount'] ) : 0,
			'strategies'   => $strategies,
			'warningCount' => isset( $raw['warningCount'] ) ? absint( $raw['warningCount'] ) : 0,
		);
	}

	/**
	 * @param array $raw Elementor page settings from converted document.
	 * @return array
	 */
	private function sanitize_elementor_page_settings( array $raw ) {
		$out = array();
		if ( isset( $raw['custom_css'] ) && is_string( $raw['custom_css'] ) ) {
			$css = wp_strip_all_tags( $raw['custom_css'], true );
			if ( '' !== $css ) {
				$out['custom_css'] = $css;
			}
		}
		return $out;
	}
}

new Figma_Elementor_Importer();
