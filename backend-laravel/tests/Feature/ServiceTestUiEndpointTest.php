<?php

namespace Tests\Feature;

use Tests\Concerns\RefreshesSeededDatabase;
use Tests\TestCase;

class ServiceTestUiEndpointTest extends TestCase
{
    use RefreshesSeededDatabase;

    public function test_catalog_requires_auth_and_lists_services(): void
    {
        $this->getJson('/api/v1/dev/service-tests')->assertUnauthorized();

        $token = $this->superAdminToken();
        $response = $this->withHeaders($this->authHeaders($token))
            ->getJson('/api/v1/dev/service-tests')
            ->assertOk();

        $keys = array_column($response->json('data.services'), 'key');
        $this->assertContains('handbook-text-cleaner', $keys);
        $this->assertContains('nlp-service', $keys);
        $this->assertGreaterThanOrEqual(30, count($keys));

        $handbook = collect($response->json('data.services'))->firstWhere('key', 'handbook-text-cleaner');
        $this->assertNotEmpty($handbook['tester_files']);
    }

    public function test_run_unknown_service_is_404(): void
    {
        $token = $this->superAdminToken();

        $this->withHeaders($this->authHeaders($token))
            ->postJson('/api/v1/dev/service-tests/no-such-service/run')
            ->assertNotFound();
    }

    public function test_nlp_accuracy_endpoint_runs_real_pipeline_on_dataset(): void
    {
        $token = $this->superAdminToken();

        $response = $this->withHeaders($this->authHeaders($token))
            ->postJson('/api/v1/dev/nlp-accuracy/run', ['checker' => 'extraction', 'scope' => 'primary'])
            ->assertOk();

        $data = $response->json('data');
        $this->assertSame('extraction', $data['checker']);
        $this->assertSame('primary', $data['scope']);
        $this->assertCount(10, $data['report']['results']);
        // Real OCR/extraction ran: scanned + blurred primaries included, phone survives.
        $this->assertEqualsWithDelta(1.0, $data['report']['overall']['phone']['value'], 0.001);
        $this->assertGreaterThan(0, $data['duration_ms']);
    }

    public function test_run_returns_accuracy_for_pure_service(): void
    {
        $token = $this->superAdminToken();

        $response = $this->withHeaders($this->authHeaders($token))
            ->postJson('/api/v1/dev/service-tests/handbook-text-cleaner/run')
            ->assertOk();

        $data = $response->json('data');
        $this->assertSame('handbook-text-cleaner', $data['key']);
        $this->assertGreaterThanOrEqual(1, $data['total']);
        $this->assertSame($data['total'], $data['passed']);
        $this->assertEqualsWithDelta(100.0, $data['accuracy'], 0.01);
        $this->assertNotEmpty($data['tests']);
        $this->assertArrayHasKey('name', $data['tests'][0]);
        $this->assertArrayHasKey('status', $data['tests'][0]);
    }
}
