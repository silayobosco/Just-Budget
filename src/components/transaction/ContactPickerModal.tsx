import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { M3Shape } from '../../theme';

export interface SimplePhoneContact {
  id: string;
  name: string;
  phone?: string;
}

interface ContactPickerOverlayProps {
  visible: boolean;
  contacts: SimplePhoneContact[];
  loading: boolean;
  theme: any;
  topInset?: number;
  bottomInset?: number;
  keyboardHeight?: number;
  onSelect: (name: string) => void;
  onRefresh: () => void;
  onClose: () => void;
}

export const ContactPickerOverlay: React.FC<ContactPickerOverlayProps> = ({
  visible,
  contacts,
  loading,
  theme,
  topInset = 0,
  bottomInset = 0,
  keyboardHeight = 0,
  onSelect,
  onRefresh,
  onClose,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  }, [contacts, search]);

  if (!visible) return null;

  const effectiveBottomPadding = keyboardHeight > 0 ? keyboardHeight : bottomInset;

  return (
    <View
      style={[
        styles.fullscreen,
        {
          backgroundColor: theme.background,
          paddingTop: topInset,
          paddingBottom: effectiveBottomPadding,
        },
      ]}
    >
      {/* Top Bar */}
      <View
        style={[
          styles.topBar,
          { backgroundColor: theme.surface, borderBottomColor: theme.divider },
        ]}
      >
        <TouchableOpacity
          onPress={() => {
            setSearch('');
            onClose();
          }}
          style={styles.iconBtn}
          accessibilityLabel="Close contact picker"
        >
          <MaterialCommunityIcons name="arrow-left" size={24} color={theme.onSurface} />
        </TouchableOpacity>

        <View style={styles.titleWrap}>
          <MaterialCommunityIcons name="account-box-outline" size={20} color={theme.primary} />
          <Text style={[styles.title, { color: theme.onSurface }]} numberOfLines={1}>
            Pick Contact ({filtered.length})
          </Text>
        </View>

        <TouchableOpacity
          onPress={onRefresh}
          style={styles.iconBtn}
          accessibilityLabel="Refresh contacts"
        >
          <MaterialCommunityIcons name="refresh" size={21} color={theme.onSurfaceVariant} />
        </TouchableOpacity>
      </View>

      {/* Body */}
      <View style={styles.body}>
        {/* Search */}
        <View
          style={[
            styles.searchBox,
            { backgroundColor: theme.surface, borderColor: theme.divider },
          ]}
        >
          <MaterialCommunityIcons name="magnify" size={18} color={theme.onSurfaceVariant} />
          <TextInput
            style={[styles.searchInput, { color: theme.onSurface }]}
            placeholder="Search name or phone number..."
            placeholderTextColor={theme.onSurfaceVariant}
            value={search}
            onChangeText={setSearch}
            autoFocus={true}
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch('')} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
              <MaterialCommunityIcons name="close-circle" size={16} color={theme.onSurfaceVariant} />
            </TouchableOpacity>
          )}
        </View>

        {/* List */}
        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="small" color={theme.primary} />
            <Text style={{ fontSize: 12.5, color: theme.onSurfaceVariant }}>Loading contacts...</Text>
          </View>
        ) : filtered.length === 0 ? (
          <View style={styles.centerBox}>
            <MaterialCommunityIcons name="account-search-outline" size={34} color={theme.onSurfaceVariant} />
            <Text style={{ fontSize: 13.5, fontWeight: '700', color: theme.onSurface }}>
              No matching contacts
            </Text>
          </View>
        ) : (
          <FlatList
            data={filtered}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            initialNumToRender={25}
            maxToRenderPerBatch={30}
            windowSize={9}
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingBottom: Platform.OS === 'android' ? 16 : 12, gap: 6 }}
            renderItem={({ item }) => {
              const initials = item.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('');
              return (
                <TouchableOpacity
                  style={[
                    styles.row,
                    { backgroundColor: theme.surface, borderColor: theme.divider },
                  ]}
                  activeOpacity={0.75}
                  onPress={() => {
                    setSearch('');
                    onSelect(item.name);
                  }}
                >
                  <View style={[styles.avatar, { backgroundColor: theme.primaryContainer }]}>
                    <Text style={{ fontSize: 12.5, fontWeight: '800', color: theme.onPrimaryContainer }}>
                      {initials || '?'}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: theme.onSurface }} numberOfLines={1}>
                      {item.name}
                    </Text>
                    {item.phone ? (
                      <Text style={{ fontSize: 12, color: theme.onSurfaceVariant }} numberOfLines={1}>
                        {item.phone}
                      </Text>
                    ) : null}
                  </View>
                  <MaterialCommunityIcons name="plus-circle-outline" size={20} color={theme.primary} />
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  fullscreen: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 500,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  titleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  body: {
    flex: 1,
    paddingHorizontal: 14,
    paddingTop: 12,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: M3Shape.full,
    borderWidth: 1,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    padding: 0,
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: M3Shape.medium,
    borderWidth: 1,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
