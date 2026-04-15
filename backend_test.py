#!/usr/bin/env python3
"""
Backend API Testing for Axon AI Web
Tests all endpoints: /api/health, /api/test-key, /api/chat
"""

import requests
import sys
import json
from datetime import datetime

class AxonAPITester:
    def __init__(self, base_url="https://buna-hub-9.preview.emergentagent.com"):
        self.base_url = base_url
        self.tests_run = 0
        self.tests_passed = 0
        self.test_results = []
        
        # Test API key provided in requirements
        self.test_api_key = "AIzaSyAf5qOM-HT5RfRFlSzDWb2Qqc0lCTz2NTM"

    def log_test(self, name, success, details="", expected_status=None, actual_status=None):
        """Log test result"""
        self.tests_run += 1
        if success:
            self.tests_passed += 1
            
        result = {
            "test_name": name,
            "success": success,
            "details": details,
            "expected_status": expected_status,
            "actual_status": actual_status,
            "timestamp": datetime.now().isoformat()
        }
        self.test_results.append(result)
        
        status = "✅ PASS" if success else "❌ FAIL"
        print(f"\n{status} - {name}")
        if details:
            print(f"   Details: {details}")
        if expected_status and actual_status:
            print(f"   Status: Expected {expected_status}, Got {actual_status}")

    def test_health_endpoint(self):
        """Test /api/health endpoint"""
        try:
            url = f"{self.base_url}/api/health"
            response = requests.get(url, timeout=10)
            
            if response.status_code == 200:
                data = response.json()
                if data.get("status") == "healthy" and "service" in data:
                    self.log_test("Health Check", True, f"Service: {data.get('service')}", 200, response.status_code)
                    return True
                else:
                    self.log_test("Health Check", False, f"Invalid response format: {data}", 200, response.status_code)
                    return False
            else:
                self.log_test("Health Check", False, f"HTTP Error", 200, response.status_code)
                return False
                
        except Exception as e:
            self.log_test("Health Check", False, f"Exception: {str(e)}")
            return False

    def test_api_key_validation_valid(self):
        """Test /api/test-key with valid key"""
        try:
            url = f"{self.base_url}/api/test-key"
            payload = {"api_key": self.test_api_key}
            response = requests.post(url, json=payload, timeout=15)
            
            if response.status_code == 200:
                data = response.json()
                if data.get("valid") == True and "model" in data:
                    self.log_test("API Key Validation (Valid)", True, f"Model: {data.get('model')}", 200, response.status_code)
                    return True
                else:
                    self.log_test("API Key Validation (Valid)", False, f"Key marked as invalid: {data}", 200, response.status_code)
                    return False
            else:
                self.log_test("API Key Validation (Valid)", False, f"HTTP Error", 200, response.status_code)
                return False
                
        except Exception as e:
            self.log_test("API Key Validation (Valid)", False, f"Exception: {str(e)}")
            return False

    def test_api_key_validation_invalid(self):
        """Test /api/test-key with invalid key"""
        try:
            url = f"{self.base_url}/api/test-key"
            payload = {"api_key": "invalid_key_123"}
            response = requests.post(url, json=payload, timeout=15)
            
            if response.status_code == 200:
                data = response.json()
                if data.get("valid") == False and "error" in data:
                    self.log_test("API Key Validation (Invalid)", True, f"Error: {data.get('error')}", 200, response.status_code)
                    return True
                else:
                    self.log_test("API Key Validation (Invalid)", False, f"Invalid key accepted: {data}", 200, response.status_code)
                    return False
            else:
                self.log_test("API Key Validation (Invalid)", False, f"HTTP Error", 200, response.status_code)
                return False
                
        except Exception as e:
            self.log_test("API Key Validation (Invalid)", False, f"Exception: {str(e)}")
            return False

    def test_chat_endpoint(self):
        """Test /api/chat endpoint"""
        try:
            url = f"{self.base_url}/api/chat"
            payload = {
                "message": "Salut! Spune doar 'Bună ziua!' în română.",
                "history": [],
                "api_key": self.test_api_key
            }
            response = requests.post(url, json=payload, timeout=30)
            
            if response.status_code == 200:
                data = response.json()
                if "response" in data and "model" in data and data["response"].strip():
                    self.log_test("Chat Endpoint", True, f"Model: {data.get('model')}, Response length: {len(data['response'])}", 200, response.status_code)
                    return True
                else:
                    self.log_test("Chat Endpoint", False, f"Invalid response format: {data}", 200, response.status_code)
                    return False
            else:
                try:
                    error_data = response.json()
                    self.log_test("Chat Endpoint", False, f"Error: {error_data.get('detail', 'Unknown error')}", 200, response.status_code)
                except:
                    self.log_test("Chat Endpoint", False, f"HTTP Error - no JSON response", 200, response.status_code)
                return False
                
        except Exception as e:
            self.log_test("Chat Endpoint", False, f"Exception: {str(e)}")
            return False

    def test_chat_with_invalid_key(self):
        """Test /api/chat with invalid API key"""
        try:
            url = f"{self.base_url}/api/chat"
            payload = {
                "message": "Test message",
                "history": [],
                "api_key": "invalid_key"
            }
            response = requests.post(url, json=payload, timeout=15)
            
            # Should return 400 or 401 for invalid key
            if response.status_code in [400, 401]:
                try:
                    data = response.json()
                    self.log_test("Chat Invalid Key", True, f"Correctly rejected: {data.get('detail')}", "400/401", response.status_code)
                    return True
                except:
                    self.log_test("Chat Invalid Key", True, f"Correctly rejected with status {response.status_code}", "400/401", response.status_code)
                    return True
            else:
                self.log_test("Chat Invalid Key", False, f"Should reject invalid key", "400/401", response.status_code)
                return False
                
        except Exception as e:
            self.log_test("Chat Invalid Key", False, f"Exception: {str(e)}")
            return False

    def run_all_tests(self):
        """Run all backend tests"""
        print("🚀 Starting Axon AI Backend API Tests")
        print(f"📍 Testing endpoint: {self.base_url}")
        print("=" * 60)
        
        # Run tests in order
        self.test_health_endpoint()
        self.test_api_key_validation_valid()
        self.test_api_key_validation_invalid()
        self.test_chat_endpoint()
        self.test_chat_with_invalid_key()
        
        # Print summary
        print("\n" + "=" * 60)
        print(f"📊 Test Summary: {self.tests_passed}/{self.tests_run} tests passed")
        
        if self.tests_passed == self.tests_run:
            print("🎉 All tests passed!")
            return True
        else:
            print(f"⚠️  {self.tests_run - self.tests_passed} tests failed")
            return False

    def get_test_results(self):
        """Return detailed test results"""
        return {
            "total_tests": self.tests_run,
            "passed_tests": self.tests_passed,
            "failed_tests": self.tests_run - self.tests_passed,
            "success_rate": (self.tests_passed / self.tests_run * 100) if self.tests_run > 0 else 0,
            "test_details": self.test_results
        }

def main():
    """Main test execution"""
    tester = AxonAPITester()
    success = tester.run_all_tests()
    
    # Save detailed results
    results = tester.get_test_results()
    with open('/app/backend_test_results.json', 'w') as f:
        json.dump(results, f, indent=2)
    
    return 0 if success else 1

if __name__ == "__main__":
    sys.exit(main())