<?php
namespace Tests\Unit\Services;
use App\Services\RoleSessionPolicy;
use Tests\TestCase;
class RoleSessionPolicyTest extends TestCase
{
    public function test_key_for_normalizes_role_names(): void
    {
        $this->assertSame('superadmin', RoleSessionPolicy::keyFor('Super Admin'));
        $this->assertSame('superadmin', RoleSessionPolicy::keyFor('super_admin'));
        $this->assertSame('superadmin', RoleSessionPolicy::keyFor(' SUPERADMIN '));
        $this->assertSame('admin', RoleSessionPolicy::keyFor('Admin'));
        $this->assertSame('admin', RoleSessionPolicy::keyFor('administrator'));
        $this->assertSame('employee', RoleSessionPolicy::keyFor('Employee'));
        $this->assertSame('employee', RoleSessionPolicy::keyFor(null));
        $this->assertSame('employee', RoleSessionPolicy::keyFor(''));
    }
    public function test_for_role_shape_and_map_ceiling(): void
    {
        foreach (['superadmin', 'admin', 'employee', null] as $role) {
            $policy = RoleSessionPolicy::forRole($role);
            $this->assertArrayHasKey('token_minutes', $policy);
            $this->assertArrayHasKey('idle_minutes', $policy);
            $this->assertGreaterThan(0, $policy['token_minutes']);
            $this->assertGreaterThan(0, $policy['idle_minutes']);
        }
        $map = RoleSessionPolicy::map();
        $this->assertSame(['superadmin', 'admin', 'employee'], array_keys($map));
        $this->assertSame(max(array_column($map, 'token_minutes')), RoleSessionPolicy::ceiling());
    }
}
