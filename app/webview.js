// app/webview.js - Fixed for expo-contacts
import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Platform,
  BackHandler,
  StatusBar,
  Alert,
  Linking,
  Modal,
  FlatList,
  Text,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Contacts from 'expo-contacts';

const APP_URL = 'https://czone-credit.web.app';

export default function WebViewScreen() {
  const webViewRef = useRef(null);
  const [loading, setLoading] = useState(true);
  const [canGoBack, setCanGoBack] = useState(false);
  const [showContactPicker, setShowContactPicker] = useState(false);
  const [contacts, setContacts] = useState([]);
  const [filteredContacts, setFilteredContacts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loadingContacts, setLoadingContacts] = useState(false);

  // Handle Android back button
  useEffect(() => {
    if (Platform.OS === 'android') {
      const backHandler = BackHandler.addEventListener(
        'hardwareBackPress',
        () => {
          if (showContactPicker) {
            setShowContactPicker(false);
            return true;
          }
          if (canGoBack && webViewRef.current) {
            webViewRef.current.goBack();
            return true;
          }
          return false;
        }
      );
      return () => backHandler.remove();
    }
  }, [canGoBack, showContactPicker]);

  // Open contact picker - FIXED for expo-contacts
  const openContactPicker = async () => {
    try {
      console.log('[Native] 📞 Opening contact picker...');
      
      // Request permission using expo-contacts
      const { status } = await Contacts.requestPermissionsAsync();
      
      if (status !== 'granted') {
        console.log('[Native] ❌ Permission denied');
        Alert.alert(
          'Permission Required',
          'Please enable Contacts permission in Settings to use this feature.',
          [
            { text: 'Open Settings', onPress: () => Linking.openSettings() },
            { text: 'Cancel', style: 'cancel' }
          ]
        );
        
        webViewRef.current?.postMessage(JSON.stringify({
          type: 'contact-picker-result',
          success: false,
          error: 'PERMISSION_DENIED'
        }));
        return;
      }

      console.log('[Native] ✅ Permission granted, loading contacts...');
      setLoadingContacts(true);

      // Load contacts using expo-contacts API
      const { data } = await Contacts.getContactsAsync({
        fields: [
          Contacts.Fields.Name,
          Contacts.Fields.PhoneNumbers,
        ],
      });

      if (data.length === 0) {
        Alert.alert('No Contacts', 'No contacts found on your device.');
        setLoadingContacts(false);
        return;
      }

      // Format contacts
      const validContacts = data
        .filter(contact => contact.phoneNumbers && contact.phoneNumbers.length > 0)
        .map(contact => ({
          id: contact.id,
          name: contact.name || 'Unknown',
          phoneNumbers: contact.phoneNumbers.map(p => ({
            number: p.number ? p.number.replace(/[^0-9+]/g, '') : '',
            label: p.label || 'mobile'
          }))
        }))
        .filter(contact => contact.phoneNumbers.some(p => p.number))
        .sort((a, b) => a.name.localeCompare(b.name));

      console.log('[Native] ✅ Loaded', validContacts.length, 'contacts');
      setContacts(validContacts);
      setFilteredContacts(validContacts);
      setShowContactPicker(true);
      setLoadingContacts(false);

    } catch (error) {
      console.error('[Native] ❌ Failed to load contacts:', error);
      setLoadingContacts(false);
      
      Alert.alert(
        'Error',
        'Failed to access contacts. Please try again.',
        [{ text: 'OK' }]
      );
      
      webViewRef.current?.postMessage(JSON.stringify({
        type: 'contact-picker-result',
        success: false,
        error: 'LOAD_FAILED',
        message: error.message
      }));
    }
  };

  // Handle contact selection
  const handleContactSelect = (contact, phoneNumber) => {
    console.log('[Native] ✅ Contact selected:', contact.name, phoneNumber);
    
    setShowContactPicker(false);
    setSearchQuery('');
    
    webViewRef.current?.postMessage(JSON.stringify({
      type: 'contact-picker-result',
      success: true,
      contact: {
        name: contact.name,
        phone: phoneNumber
      }
    }));
  };

  // Search contacts
  const handleSearch = (query) => {
    setSearchQuery(query);
    if (query.trim() === '') {
      setFilteredContacts(contacts);
    } else {
      const filtered = contacts.filter(contact =>
        contact.name.toLowerCase().includes(query.toLowerCase()) ||
        contact.phoneNumbers.some(p => p.number.includes(query))
      );
      setFilteredContacts(filtered);
    }
  };

  // Injected JavaScript
  const injectedJavaScript = `
    (function() {
      if (window.__mobileWrapperInitialized) {
        return true;
      }
      window.__mobileWrapperInitialized = true;
      
      console.log('[Mobile] 🚀 Initializing...');
      
      // Setup viewport
      function setupViewport() {
        let meta = document.querySelector('meta[name="viewport"]');
        if (!meta) {
          meta = document.createElement('meta');
          meta.name = 'viewport';
          document.head.appendChild(meta);
        }
        meta.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
      }

      // Mobile styles
      function injectStyles() {
        if (document.getElementById('mobile-styles')) return;
        
        const style = document.createElement('style');
        style.id = 'mobile-styles';
        style.textContent = \`
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            width: 100% !important;
            overflow-x: hidden !important;
            -webkit-text-size-adjust: 100% !important;
          }
          
          input, select, textarea, button {
            font-size: 16px !important;
          }
          
          * {
            -webkit-tap-highlight-color: transparent !important;
          }
        \`;
        document.head.appendChild(style);
      }

      // Contact picker bridge
      if (!window.navigator.contacts) {
        window.navigator.contacts = {};
      }
      
      window.navigator.contacts.select = async function(properties, options) {
        return new Promise((resolve, reject) => {
          console.log('[Mobile] 📞 Contact picker requested');
          
          window.__handleContactPickerResult = function(result) {
            if (result.success && result.contact) {
              resolve([{
                name: [result.contact.name || ''],
                tel: [result.contact.phone || '']
              }]);
            } else {
              reject(new Error(result.error || 'Contact picker cancelled'));
            }
            delete window.__handleContactPickerResult;
          };
          
          try {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              type: 'open-contact-picker'
            }));
          } catch (e) {
            console.error('[Mobile] ❌ Failed to request contact picker:', e);
            reject(new Error('Contact picker not available'));
            delete window.__handleContactPickerResult;
          }
        });
      };

      setupViewport();
      injectStyles();
      
      console.log('[Mobile] ✅ Initialized');
    })();
    true;
  `;

  // Handle messages from WebView
  const onMessage = (event) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      
      if (data.type === 'open-contact-picker') {
        console.log('[Native] 📞 Contact picker requested from web');
        openContactPicker();
      }
    } catch (err) {
      // Ignore parse errors
    }
  };

  const onError = (syntheticEvent) => {
    const { nativeEvent } = syntheticEvent;
    console.error('[Native] ❌ WebView Error:', nativeEvent);
    
    Alert.alert(
      'Connection Error',
      'Failed to load the app. Check your internet connection.',
      [
        { text: 'Retry', onPress: () => webViewRef.current?.reload() },
        { text: 'Cancel', style: 'cancel' }
      ]
    );
  };

  const onNavigationStateChange = (navState) => {
    setCanGoBack(navState.canGoBack);
  };

  const onLoadEnd = () => {
    console.log('[Native] ✅ Page loaded');
    setLoading(false);
  };

  // Render contact item
  const renderContactItem = ({ item }) => (
    <View style={styles.contactItem}>
      <Text style={styles.contactName}>{item.name}</Text>
      {item.phoneNumbers.map((phone, index) => (
        <TouchableOpacity
          key={index}
          style={styles.phoneButton}
          onPress={() => handleContactSelect(item, phone.number)}
        >
          <Text style={styles.phoneNumber}>{phone.number}</Text>
          {phone.label && <Text style={styles.phoneLabel}>{phone.label}</Text>}
        </TouchableOpacity>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <StatusBar barStyle="dark-content" backgroundColor="#ffffff" />
      
      <WebView
        ref={webViewRef}
        source={{ uri: APP_URL }}
        
        javaScriptEnabled={true}
        injectedJavaScript={injectedJavaScript}
        onMessage={onMessage}
        
        domStorageEnabled={true}
        sharedCookiesEnabled={true}
        thirdPartyCookiesEnabled={true}
        cacheEnabled={true}
        
        androidHardwareAccelerationDisabled={false}
        
        scalesPageToFit={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        keyboardDisplayRequiresUserAction={false}
        
        allowsInlineMediaPlayback={true}
        
        originWhitelist={['https://*', 'http://*']}
        
        onLoadStart={() => setLoading(true)}
        onLoadEnd={onLoadEnd}
        onNavigationStateChange={onNavigationStateChange}
        onError={onError}
        
        style={styles.webview}
      />

      {/* Loading indicator for contacts */}
      {loadingContacts && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#0066cc" />
          <Text style={styles.loadingText}>Loading contacts...</Text>
        </View>
      )}

      {/* Contact Picker Modal */}
      <Modal
        visible={showContactPicker}
        animationType="slide"
        onRequestClose={() => setShowContactPicker(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Select Contact</Text>
            <TouchableOpacity
              onPress={() => setShowContactPicker(false)}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>
          </View>

          <TextInput
            style={styles.searchInput}
            placeholder="Search contacts..."
            value={searchQuery}
            onChangeText={handleSearch}
            autoCorrect={false}
          />

          <FlatList
            data={filteredContacts}
            keyExtractor={(item) => item.id}
            renderItem={renderContactItem}
            style={styles.contactList}
            ListEmptyComponent={
              <Text style={styles.emptyText}>No contacts found</Text>
            }
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  webview: {
    flex: 1,
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
  },
  closeButton: {
    padding: 8,
  },
  closeButtonText: {
    fontSize: 24,
    color: '#666',
  },
  searchInput: {
    margin: 16,
    padding: 12,
    backgroundColor: '#f5f5f5',
    borderRadius: 8,
    fontSize: 16,
  },
  contactList: {
    flex: 1,
  },
  contactItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  contactName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
    marginBottom: 8,
  },
  phoneButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: '#f8f8f8',
    borderRadius: 6,
    marginTop: 4,
  },
  phoneNumber: {
    fontSize: 15,
    color: '#0066cc',
  },
  phoneLabel: {
    fontSize: 12,
    color: '#666',
    textTransform: 'capitalize',
  },
  emptyText: {
    textAlign: 'center',
    padding: 32,
    fontSize: 16,
    color: '#999',
  },
});